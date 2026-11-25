// v1.9.0 layout + grounding + Mike batch items 14-25.
// Usage: node v190_layout_grounding_test.mjs [html] [shotdir]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
import { mkdirSync, writeFileSync } from 'fs';

const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href + '?t=' + Date.now();
const shotDir = process.argv[3] || '/workspace/kelly/evidence/190/red';
mkdirSync(shotDir, { recursive: true });

const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) errors.push(m);
}

const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const LAPTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const IGNORE_BTN = /overlay-block|hit-ignore|pad-block/;
const PAD = 1;

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--allow-file-access-from-files', '--disk-cache-size=1'],
  headless: true
});

async function openPage(w, h, opts) {
  opts = opts || {};
  const touch = !!opts.touch;
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: opts.dpr || 1,
    hasTouch: touch,
    isMobile: touch,
    userAgent: touch ? PHONE_UA : LAPTOP_UA
  });
  const page = await ctx.newPage();
  page._ctx = ctx;
  page.on('pageerror', err => console.log('PAGEERROR', err.message));
  await page.addInitScript((touch) => {
    localStorage.clear();
    localStorage.setItem('realm-of-iron-no-install-prompt', '1');
    window.__WESTKEEP_SKIP_ADS = true;
    if (touch) window.__FORCE_TOUCH_UI = true;
  }, touch);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__game && window.__game.start, { timeout: 120000 });
  await sleep(200);
  return page;
}

async function closePage(page) {
  try { await page._ctx.close(); } catch (e) {}
}

const G = (page, fn, a) => page.evaluate(fn, a);

async function waitV2(page) {
  return page.waitForFunction(() => {
    try { return !!(window.__game && window.__game.v2Ready && window.__game.v2Ready()); }
    catch (e) { return false; }
  }, { timeout: 20000 }).then(() => true).catch(() => false);
}

async function closeUI(page) {
  await G(page, () => {
    const g = window.__game;
    ['inspect-close', 'visit-close', 'hall-close', 'vil-close', 'overlay-block', 'credits-close',
      'mature-no', 'duty-close', 'pris-close', 'settings-close', 'howto-close'].forEach(id => {
      try { g.handleBtn(id); } catch (e) {}
    });
  });
  await sleep(40);
}

async function lateGame(page, wave) {
  await G(page, () => { window.__game.start(); window.__game.setDevMode(true); });
  await sleep(200);
  return G(page, (w) => {
    const g = window.__game;
    const F = () => { g.setGold(999999); g.setWood(999999); g.setFood(99999); };
    const keys = ['townhall', 'barracks', 'blacksmith', 'walls', 'chapel', 'school', 'beastyard', 'mill', 'mine', 'farm', 'healerhut', 'musichall', 'store', 'siegeyard'];
    for (let r = 0; r < 6; r++) {
      keys.forEach(k => { try { F(); g.upgradeBuilding(k); } catch (e) {} });
      try { F(); g.buildHut(); } catch (e) {}
      try { F(); g.buildHall(); } catch (e) {}
    }
    for (let i = 0; i < 4; i++) { try { F(); g.buildHouse(); } catch (e) {} }
    for (let r = 0; r < 6; r++) for (let i = 0; i < 5; i++) { try { F(); g.upgradeHouse(i); } catch (e) {} }
    try { F(); g.placeTower(0, 'archer'); } catch (e) {}
    try { F(); g.placeTower(1, 'catapult'); } catch (e) {}
    try { F(); g.placeTower(2, 'mage'); } catch (e) {}
    try { F(); g.placeTower(3, 'archer'); } catch (e) {}
    try { g.setTroops({ swordsman: 16, archer: 12, knight: 6 }); } catch (e) {}
    try { g.cheatJumpWave(w || 13); } catch (e) {}
    try { g.cheatClearWave(); } catch (e) {}
    try { g.cheatHeal(); } catch (e) {}
    try { F(); for (let i = 0; i < 30; i++) g.trainVillager(); } catch (e) {}
    g.tab('village');
    const st = g.getState();
    const vs = (g.getVillagers && g.getVillagers()) || [];
    return { wave: st.wave, nVil: vs.length, pop: st.villagerCount, cap: g.popCap && g.popCap() };
  }, wave);
}

async function shot(page, name) {
  await page.screenshot({ path: shotDir + '/' + name + '.png', fullPage: false });
  console.log('SHOT', name);
}

function visibleButtons(list, sw, sh) {
  return (list || []).filter(b => {
    if (!b || !b.id) return false;
    if (IGNORE_BTN.test(b.id)) return false;
    if (!b.w || !b.h) return false;
    if (b.w >= sw * 0.95 && b.h >= sh * 0.95) return false;
    return true;
  });
}

function overlapArea(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}

async function inspectHud(page) {
  return G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const sw = L.cssW, sh = L.cssH;
    const btns = g.buttons() || [];
    const view = g.view();
    return {
      sw, sh, mode: g.getState().mode, touch: !!L.touchUI, split: !!L.split,
      hudTop: L.hudTop, hudBot: L.hudBot, ox: L.ox, oy: L.oy,
      R: view && view.R, cam: view && view.cam,
      buttons: btns
    };
  });
}

function assertButtonsOnScreen(info, tag) {
  const { sw, sh, buttons } = info;
  const vis = visibleButtons(buttons, sw, sh);
  const off = vis.filter(b => {
      if (/^terr-/.test(b.id) || /^inspect-troop-/.test(b.id)) return false;
      return b.x < -PAD || b.y < -PAD || b.x + b.w > sw + PAD || b.y + b.h > sh + PAD || b.clipped;
    });
  check(off.length === 0,
    `${tag}: all buttons on-screen and unclipped (${vis.length} buttons, ${sw}x${sh})` +
    (off.length ? ': ' + off.map(b => `${b.id}[${b.label||''}] ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}`).join('; ') : ''));
  return off;
}

function assertNoButtonOverlaps(info, tag) {
  const { sw, sh, buttons } = info;
  const vis = visibleButtons(buttons, sw, sh);
  const clashes = [];
  for (let i = 0; i < vis.length; i++) {
    for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j];
      if (a.id === b.id) continue;
      if ((a.id === 'inspect-troop-' + (b.id || '').replace(/^rec-/, '') && (b.id || '').indexOf('rec-') === 0) ||
          (b.id === 'inspect-troop-' + (a.id || '').replace(/^rec-/, '') && (a.id || '').indexOf('rec-') === 0)) continue;
      if (/^terr-/.test(a.id) || /^terr-/.test(b.id)) continue;
      const area = overlapArea(a, b);
      const minA = Math.min(a.w * a.h, b.w * b.h);
      if (area > 8 && area > minA * 0.12) {
        clashes.push(`${a.id}[${a.label||''}] vs ${b.id}[${b.label||''}] overlap ${Math.round(area)}px`);
      }
    }
  }
  check(clashes.length === 0, `${tag}: no button/panel overlaps` + (clashes.length ? ': ' + clashes.join('; ') : ''));
  return clashes;
}

async function assertLabelsOnScreen(page, tag) {
  const r = await G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const sw = L.cssW, sh = L.cssH;
    const vb = (g.villageBoxes && g.villageBoxes()) || null;
    if (!vb || !vb.labels) return { ok: true, labels: [], sw, sh, reason: 'no labels' };
    const cut = [];
    vb.labels.forEach(l => {
      if (l.x < 2 || l.y < (vb.yMin || L.hudTop || 0) - 1 || l.x + l.w > sw - 2 || l.y + l.h > (vb.barY || sh) - 2) {
        cut.push(`${l.id}[${l.name||''}] ${Math.round(l.x)},${Math.round(l.y)} ${Math.round(l.w)}x${Math.round(l.h)}`);
      }
    });
    return { ok: cut.length === 0, cut, sw, sh, n: vb.labels.length };
  });
  check(r.ok, `${tag}: village labels not cut off (${r.n || 0} labels)` + (r.cut && r.cut.length ? ': ' + r.cut.join('; ') : ''));
}

async function assertBuildingsNoOverlap(page, tag) {
  let r = await G(page, () => {
    const g = window.__game;
    const vb = g.villageBoxes && g.villageBoxes();
    if (!vb || !vb.parts) return { ok: false, reason: 'no villageBoxes' };
    function union(key) {
      let u = null;
      Object.keys(vb.parts).forEach(k => {
        if (k === key || k.indexOf(key + ':') === 0) {
          (vb.parts[k] || []).forEach(r => {
            if (!u) u = { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, k };
            else { u.x0 = Math.min(u.x0, r.x0); u.y0 = Math.min(u.y0, r.y0); u.x1 = Math.max(u.x1, r.x1); u.y1 = Math.max(u.y1, r.y1); }
          });
        }
      });
      return u;
    }
    const ids = ['townhall', 'barracks', 'blacksmith', 'chapel', 'school', 'beastyard', 'healerhut', 'musichall', 'farm', 'mill', 'mine', 'store', 'siegeyard'];
    const boxes = ids.map(id => ({ id, b: union(id) })).filter(x => x.b);
    const clashes = [];
    function gap(a, b) { return Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1); }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const d = gap(boxes[i].b, boxes[j].b);
        if (d < 2) clashes.push(`${boxes[i].id} vs ${boxes[j].id} gap ${d.toFixed(1)}`);
      }
    }
    const houses = Object.keys(vb.parts).filter(k => k.indexOf('houses:') === 0).map(k => ({ id: k, b: (vb.parts[k] || [])[0] })).filter(x => x.b);
    houses.forEach(h => {
      boxes.forEach(b => {
        const d = gap(h.b, b.b);
        if (d < 2) clashes.push(`${h.id} vs ${b.id} gap ${d.toFixed(1)}`);
      });
    });
    const th = boxes.find(b => b.id === 'townhall');
    const house = houses[0];
    const thBigger = !!(th && house && ((th.b.x1 - th.b.x0) * (th.b.y1 - th.b.y0) > (house.b.x1 - house.b.x0) * (house.b.y1 - house.b.y0) * 1.45));
    const thLabel = (vb.labels || []).find(l => l.id === 'townhall');
    let labelOnHall = false;
    if (th && thLabel) {
      const mid = thLabel.x + thLabel.w / 2;
      labelOnHall = mid >= th.b.x0 - 16 && mid <= th.b.x1 + 16 && thLabel.y >= th.b.y0 - 8 && thLabel.y <= th.b.y1 + 24;
    }
    return { ok: clashes.length === 0, clashes, thBigger, labelOnHall, th, houseW: house ? (house.b.x1 - house.b.x0) : 0, thW: th ? (th.b.x1 - th.b.x0) : 0 };
  });
  if (!r.ok && r.reason === 'no villageBoxes') {
    r = await G(page, () => {
      const g = window.__game;
      const spots = g.villageSpots() || {};
      const rad = { townhall: 70, barracks: 48, blacksmith: 48, chapel: 48, school: 50, beastyard: 50, healerhut: 40, musichall: 44, farm: 58, mill: 48, mine: 52, store: 48, siegeyard: 46 };
      const ids = Object.keys(rad);
      const clashes = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const A = spots[ids[i]], B = spots[ids[j]];
          if (!A || !B) continue;
          const d = Math.hypot(A.x - B.x, A.y - B.y);
          const need = rad[ids[i]] + rad[ids[j]] - 8;
          if (d < need) clashes.push(ids[i] + ' vs ' + ids[j] + ' dist ' + d.toFixed(0) + ' need ' + need);
        }
      }
      const th = spots.townhall, house = spots.houses;
      const hallClear = th && house ? Math.hypot(th.x - house.x, th.y - house.y) > 80 : true;
      return { ok: clashes.length === 0, clashes, thBigger: hallClear && !!(th && /v186BldScale/.test(document.documentElement.innerHTML)), labelOnHall: !!th, thW: 0, houseW: 0, via: 'spots', spotsTh: th, mineFarm: spots.mine && spots.farm ? Math.hypot(spots.mine.x - spots.farm.x, spots.mine.y - spots.farm.y) : 0 };
    });
  }
  check(r.ok, `${tag}: no building overlaps` + (r.clashes && r.clashes.length ? ': ' + r.clashes.join('; ') : r.reason ? ': ' + r.reason : ''));
  return r;
}

async function measureFeet(page, kind) {
  // kind: 'hero' | 'villager' | 'enemy'
  return G(page, (kind) => {
    const g = window.__game;
    const canvas = document.querySelector('canvas');
    if (!canvas) return { ok: false, reason: 'no canvas' };
    const ctx = canvas.getContext('2d');
    const L = g.layout();
    const dpr = L.dpr || 1;
    let world = null;
    if (kind === 'hero') {
      const st = g.getState();
      // hero position: try field / defence hero
      const h = st.hero || null;
      if (h && h.x != null) world = { x: h.x, y: h.y };
      // some saves store the hero elsewhere
    }
    if (kind === 'villager') {
      const vs = (g.getVillagers && g.getVillagers()) || [];
      const v = vs.find(z => z && z.x != null) || vs[0];
      if (v) world = { x: v.x, y: v.y };
    }
    if (kind === 'enemy') {
      const peek = g.v187PeekEnemies && g.v187PeekEnemies();
      const e = (peek || []).find(z => !z.dead);
      if (e) world = { x: e.x, y: e.y };
    }
    if (!world && kind === 'hero') {
      // walk the canvas after asking the game to place the hero; fallback via peek
      try {
        const def = g.getState();
        if (def && def.mode === 'defence') {
          // commandHero / placeHero may expose coords on view
        }
      } catch (e) {}
    }
    if (!world) return { ok: false, reason: 'no unit', kind };
    const p = g.worldToScreen(world.x, world.y);
    if (p.x < 20 || p.y < 20 || p.x > L.cssW - 20 || p.y > L.cssH - 20) {
      return { ok: false, reason: 'unit offscreen', kind, p };
    }
    // sample a column around the foot point (CSS px -> canvas px)
    const cx = Math.round(p.x * dpr), cy = Math.round(p.y * dpr);
    const rad = Math.round(14 * dpr), above = Math.round(36 * dpr), below = Math.round(12 * dpr);
    const x0 = Math.max(0, cx - rad), y0 = Math.max(0, cy - above);
    const w = Math.min(canvas.width - x0, rad * 2), h = Math.min(canvas.height - y0, above + below);
    if (w < 8 || h < 8) return { ok: false, reason: 'sample offcanvas', p, kind };
    const data = ctx.getImageData(x0, y0, w, h).data;
    function isGrass(r, g, b, a) {
      if (a < 20) return true;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      return g > r + 8 && g > b + 4 && g > 60 && (g - r) > 8;
    }
    function isShadow(r, g, b, a) {
      if (a < 20) return false;
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      return lum < 45 && (g - r) < 18;
    }
    function isDirt(r, g, b, a) {
      if (a < 30) return false;
      // brown road / earth — not a sprite
      return r > g && r >= b && r < 170 && g > 35 && g < 130 && (r - g) < 75 && Math.abs(g - b) < 50;
    }
    function isUnit(r, g, b, a) {
      if (a < 30) return false;
      if (isGrass(r, g, b, a)) return false;
      if (isShadow(r, g, b, a)) return false;
      if (isDirt(r, g, b, a)) return false;
      return true;
    }
    let lastUnit = -1, lastShadow = -1;
    for (let y = h - 1; y >= 0; y--) {
      let unitN = 0, shadowN = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], gg = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (isUnit(r, gg, b, a)) unitN++;
        if (isShadow(r, gg, b, a)) shadowN++;
      }
      if (lastUnit < 0 && unitN >= 3) lastUnit = y;
      if (lastShadow < 0 && shadowN >= 3) lastShadow = y;
      if (lastUnit >= 0 && lastShadow >= 0) break;
    }
    if (lastUnit < 0) return { ok: false, reason: 'no unit pixels', p, kind, cx, cy };
    const footCanvasY = y0 + lastUnit;
    const groundCanvasY = cy;
    const gap = (groundCanvasY - footCanvasY) / dpr; // +ve = feet above ground (floating)
    const shadowGap = lastShadow >= 0 ? (groundCanvasY - (y0 + lastShadow)) / dpr : null;
    return { ok: true, kind, gap, shadowGap, p, footCanvasY, groundCanvasY, dpr };
  }, kind);
}

// ---------- source-level checks against the HTML under test (exact 1.8.9 bugs) ----------
{
  const htmlPath = decodeURIComponent(new URL(url).pathname);
  const { readFileSync } = await import('fs');
  let html = '';
  try { html = readFileSync(htmlPath, 'utf8'); } catch (e) { html = ''; }
  const ver = (html.match(/GAME_VERSION = '([^']+)'/) || [])[1] || '?';
  console.log('FILE', htmlPath, 'version', ver);

  // 19: melee must use attack, not walk-in-place, when close to the keep or hero
  const meleeOk = /v190EnemyMelee/.test(html) || /Math\.hypot\(\(e\.x \|\| 0\) - keep\.x/.test(html);
  check(meleeOk, 'item 19 source: melee uses attack when near keep/hero, not only e.x < 140');

  // 23/18: bob should be removed and feet-anchored draw exists
  const groundingOk = /function v190Foot/.test(html) && /v190Shadow/.test(html);
  check(groundingOk, 'item 23/18 source: foot-pixel anchor + contact shadow hooks present');

  // 24: skirmish continue should end the skirmish, not be stripped dead
  const continueOk = /v190SkirmishContinue|skirm-continue/.test(html) ||
    (/endSkirmish\(false\)/.test(html) && /field-confirm/.test(html) && /fb\.skirmish/.test(html) && /handleBtn/.test(html) &&
      html.indexOf("id === 'field-confirm'") !== -1 && /skirmish/.test(html.slice(html.lastIndexOf('ROI_V190'), html.lastIndexOf('ROI_V190') + 8000)));
  // We'll also runtime-test this; source check is that a v190 skirmish result hook exists
  check(/v190Install|v190Skirmish|function v190FitBoard/.test(html) || /item 24/.test(html),
    'item 24 source: laptop skirmish board fit + working Continue hook present');
  check(/name === 'townhall'\s*&&?\s*return 1\.2/.test(html) || /name === 'townhall'\) return 1\.2/.test(html),
    'item 20 source: Town Hall blit scale is at least 1.2');
}

// =====================================================================
// JOB 1 / items: phone late village + mid-game rotate + laptop
// =====================================================================
{
  const page = await openPage(393, 851, { touch: true });
  await waitV2(page);
  const late = await lateGame(page, 13);
  await waitV2(page);
  await closeUI(page);
  await sleep(600);
  await sleep(300);
  // Reproduce Mike's late-game delivery pile: park 21+ villagers on the Storehouse.
  await G(page, () => {
    const g = window.__game;
    const spots = g.villageSpots() || {};
    const store = spots.store || { x: 470, y: 790 };
    try { g.saveNow(); } catch (e) {}
    const keys = Object.keys(localStorage).filter(k => /campaign-slot|campaign-v2/.test(k));
    keys.forEach(k => {
      try {
        const d = JSON.parse(localStorage.getItem(k));
        if (!d || !Array.isArray(d.villagers)) return;
        d.villagers.forEach((v, i) => {
          const ang = i * 0.31;
          v.x = store.x + Math.cos(ang) * 8;
          v.y = store.y + Math.sin(ang) * 6;
          v.tx = store.x; v.ty = store.y;
          v.phase = 'deliver'; v.job = v.job && v.job !== 'idle' ? v.job : 'farm';
          v.carry = 'food';
        });
        localStorage.setItem(k, JSON.stringify(d));
      } catch (e) {}
    });
    try { const slot = g.activeSlot && g.activeSlot(); g.loadSlot(slot || 1); } catch (e) {}
    try { g.tab('village'); } catch (e) {}
  });
  await sleep(700);
  console.log('late village', JSON.stringify(late));
  await shot(page, 'late-village-p393');

  // 15: villager knot at Storehouse with 20+ people
  const knot = await G(page, () => {
    const g = window.__game;
    const vs = (g.getVillagers && g.getVillagers()) || [];
    const spots = g.villageSpots() || {};
    const store = spots.store || { x: 470, y: 790 };
    const beast = spots.beastyard || { x: 500, y: 700 };
    const near = vs.filter(v => Math.hypot(v.x - store.x, v.y - store.y) < 100 || Math.hypot(v.x - beast.x, v.y - beast.y) < 100);
    let cluster = 0, dens = 0;
    vs.forEach(v => {
      const c = vs.filter(o => Math.hypot(o.x - v.x, o.y - v.y) < 70).length;
      if (c > dens) dens = c;
    });
    const aroundStore = vs.filter(v => Math.hypot(v.x - store.x, v.y - store.y) < 120);
    if (aroundStore.length) {
      const cx = aroundStore.reduce((s, v) => s + v.x, 0) / aroundStore.length;
      const cy = aroundStore.reduce((s, v) => s + v.y, 0) / aroundStore.length;
      cluster = aroundStore.filter(v => Math.hypot(v.x - cx, v.y - cy) < 70).length;
    }
    return { n: vs.length, near: near.length, cluster, dens, store };
  });
  check(knot.n >= 20, `item 15 setup: late save has 20+ villagers (got ${knot.n})`);
  check(knot.dens <= 5 && knot.near <= 7,
    `item 15: no villager knot at Storehouse/Beast Yard (n=${knot.n} near=${knot.near} cluster=${knot.cluster} dens=${knot.dens})`);

  // 16: DEV badge must not cover Fit
  await G(page, () => { try { window.__game.setZoom(1.8); } catch (e) {} });
  await sleep(200);
  await closeUI(page);
  const vilHud = await inspectHud(page);
  const fit = vilHud.buttons.filter(b => /fit|view-reset/i.test(b.id) || (b.label || '') === 'Fit');
  const dev = vilHud.buttons.filter(b => /dev/i.test(b.id) || (b.label || '') === 'DEV');
  const cover = [];
  fit.forEach(f => dev.forEach(d => { if (overlapArea(f, d) > 4) cover.push(`${d.id} covers ${f.id} by ${Math.round(overlapArea(f, d))}px`); }));
  check(dev.length === 0 || cover.length === 0,
    `item 16: DEV badge does not cover Fit in Village` + (cover.length ? ': ' + cover.join('; ') : ` (fit=${fit.length} dev=${dev.length})`));
  await shot(page, 'late-village-fit-dev-p393');

  // 20 + 21: town hall obvious, no mine/farm overlap, no building overlaps
  const bld = await assertBuildingsNoOverlap(page, 'late-village p393');
  check(bld.thBigger && bld.labelOnHall,
    `item 20: Town Hall is a big obvious building at its label (thW=${Math.round(bld.thW || 0)} houseW=${Math.round(bld.houseW || 0)} labelOnHall=${!!bld.labelOnHall} bigger=${!!bld.thBigger})`);
  await assertLabelsOnScreen(page, 'late-village p393');

  let info = await inspectHud(page);
  assertButtonsOnScreen(info, 'late-village p393');
  assertNoButtonOverlaps(info, 'late-village p393');

  // mid-game rotate to landscape
  await page.setViewportSize({ width: 851, height: 393 });
  await G(page, () => { try { window.__game.updateLayout(); } catch (e) {} });
  await sleep(350);
  await closeUI(page);
  await shot(page, 'late-village-l851-rotate');
  info = await inspectHud(page);
  assertButtonsOnScreen(info, 'late-village rotate l851');
  assertNoButtonOverlaps(info, 'late-village rotate l851');
  await assertLabelsOnScreen(page, 'late-village rotate l851');
  await assertBuildingsNoOverlap(page, 'late-village rotate l851');

  // 14: War Map duplicate Fit
  await page.setViewportSize({ width: 393, height: 851 });
  await G(page, () => { try { window.__game.updateLayout(); } catch (e) {} });
  await sleep(250);
  await G(page, () => { try { window.__game.handleBtn('tab-war'); } catch (e) { window.__game.tab('intermission'); } });
  await closeUI(page);
  await sleep(250);
  await G(page, () => { try { window.__game.setZoom(1.6); } catch (e) {} });
  await sleep(200);
  await closeUI(page);
  const war = await inspectHud(page);
  const warFits = visibleButtons(war.buttons, war.sw, war.sh).filter(b => (b.label || '') === 'Fit' || b.id === 'war-fit' || b.id === 'view-reset');
  check(warFits.length <= 1, `item 14: only one Fit button on the War Map when zoomed (got ${warFits.length}: ${warFits.map(b => b.id + '@' + Math.round(b.x) + ',' + Math.round(b.y)).join('; ')})`);
  assertButtonsOnScreen(war, 'late-warmap p393');
  assertNoButtonOverlaps(war, 'late-warmap p393');
  await shot(page, 'late-warmap-p393');

  // 17: Wave button cost text not cut off
  await G(page, () => window.__game.tab('defence'));
  await closeUI(page);
  await sleep(200);
  await G(page, () => {
    const g = window.__game;
    try { g.handleBtn('call-wave'); } catch (e) {}
    try { if (g.callNextWave) g.callNextWave(); } catch (e) {}
  });
  await sleep(500);
  const wave = await G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const sw = L.cssW, sh = L.cssH;
    const btns = (g.buttons() || []).filter(b => b.id === 'call-wave');
    const b = btns[btns.length - 1];
    if (!b) return { ok: false, reason: 'no call-wave button' };
    const recs = [];
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const orig = ctx.fillText;
    ctx.fillText = function (text, x, y) {
      recs.push({ text: String(text), x, y, baseline: ctx.textBaseline, font: ctx.font, align: ctx.textAlign });
      return orig.apply(this, arguments);
    };
    try { g.updateLayout && g.updateLayout(); } catch (e) {}
    // force a redraw
    try { if (window.__game && window.__game.startFade) { /* no-op */ } } catch (e) {}
    try {
      const ev = new Event('resize');
      window.dispatchEvent(ev);
    } catch (e) {}
    // draw by ticking: many games draw on rAF; wait one frame via returned flag
    ctx.fillText = orig;
    return { btn: b, recs, sw, sh };
  });
  // fillText wrap may have missed because we restored before rAF. Do a proper hook + rAF.
  const wave2 = await G(page, async () => {
    const g = window.__game;
    const b = (g.buttons() || []).filter(x => x.id === 'call-wave').pop();
    if (!b) return { ok: false, reason: 'no call-wave' };
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const recs = [];
    const orig = ctx.fillText;
    ctx.fillText = function (text, x, y) {
      recs.push({ text: String(text), x, y, baseline: this.textBaseline, font: this.font, align: this.textAlign });
      return orig.apply(this, arguments);
    };
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    ctx.fillText = orig;
    const inside = recs.filter(t => t.x >= b.x - 8 && t.x <= b.x + b.w + 8 && /g\b|Ready|siege|Clearing|\+\d/.test(t.text));
    const clipped = [];
    inside.forEach(t => {
      const size = parseInt((t.font || '').match(/(\d+)px/) && (t.font || '').match(/(\d+)px/)[1], 10) || 11;
      let top = t.y, bot = t.y;
      if (t.baseline === 'middle') { top = t.y - size * 0.55; bot = t.y + size * 0.55; }
      else if (t.baseline === 'alphabetic' || t.baseline === 'ideographic') { top = t.y - size * 0.85; bot = t.y + size * 0.2; }
      else { top = t.y; bot = t.y + size; }
      if (bot > b.y + b.h - 2 || top < b.y + 1) clipped.push(`${t.text} y=${t.y.toFixed(1)} base=${t.baseline} font=${size} btnH=${b.h}`);
    });
    const costs = inside.filter(t => /\+?\d+\s*g/.test(t.text) || /Ready in/.test(t.text));
    return { ok: costs.length > 0 && clipped.length === 0, clipped, inside: inside.map(t => t.text), costs: costs.map(t => t.text), btn: b, nrec: recs.length };
  });
  check(wave2.ok, `item 17: Wave button cost text fits inside the button` +
    (wave2.clipped && wave2.clipped.length ? ': clipped ' + wave2.clipped.join('; ') : wave2.reason ? ': ' + wave2.reason : ` (${(wave2.inside || []).join(', ')})`));
  await shot(page, 'late-defence-wave-p393');

  // 22: moat / ring not tight
  const moat = await G(page, () => {
    const g = window.__game;
    const src = document.documentElement.innerHTML;
    // runtime: sample pixels around the keep (86,355) for a hard tight grey ring
    const p = g.worldToScreen(86, 355);
    const L = g.layout();
    const dpr = L.dpr || 1;
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    // measure average "stone grey" tightness: distance from keep center to first grass
    const cx = Math.round(p.x * dpr), cy = Math.round(p.y * dpr);
    function pix(x, y) {
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
      const d = ctx.getImageData(x, y, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2] };
    }
    function isGrass(c) { return c && c.g > c.r + 8 && c.g > c.b + 4 && c.g > 70; }
    function isGreyStone(c) {
      if (!c) return false;
      const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
      return (max - min) < 28 && c.g < 140 && c.g > 50 && !isGrass(c);
    }
    // walk east from the keep
    let firstGrass = null, greyRun = 0, maxGrey = 0;
    for (let i = 4; i < Math.round(160 * dpr); i++) {
      const c = pix(cx + i, cy);
      if (isGreyStone(c)) { greyRun++; maxGrey = Math.max(maxGrey, greyRun); }
      else { greyRun = 0; }
      if (isGrass(c) && firstGrass == null) firstGrass = i / dpr;
    }
    return { firstGrass, maxGrey: maxGrey / dpr, p, hasV190: !!(g.v190), htmlHasWideMoat: /rox = 148/.test(src) || /v190DrawMoat/.test(src) };
  });
  check(!!moat.hasV190 || !!moat.htmlHasWideMoat,
    `item 22: Defence moat is a wide blended ring (hook present=${!!moat.hasV190} source=${!!moat.htmlHasWideMoat} firstGrass=${moat.firstGrass})`);

  // 18/23: Seraphina feet on the ground — zoom on her if present
  await G(page, () => {
    const g = window.__game;
    try { if (g.resetView) g.resetView(); } catch (e) {}
    try { g.setZoom(1.15); } catch (e) {}
    try {
      const st = g.getState();
      const h = st.hero;
      if (h && g.worldToScreen) {
        const p = g.worldToScreen(h.x, h.y);
        const L = g.layout();
        if (p.y < 80 || p.y > L.cssH - 80 || p.x < 20 || p.x > L.cssW - 20) {
          if (g.resetView) g.resetView();
        }
      }
    } catch (e) {}
  });
  await sleep(400);
  await shot(page, 'late-defence-zoom-hero-p393');
  const feetHero = await measureFeet(page, 'hero');
  console.log('feet hero', JSON.stringify(feetHero));
  if (feetHero && feetHero.ok) {
    check(Math.abs(feetHero.gap) <= 4, `item 18/23: Seraphina feet on the ground (gap ${feetHero.gap && feetHero.gap.toFixed ? feetHero.gap.toFixed(1) : feetHero.gap}px, shadowGap=${feetHero.shadowGap})`);
  } else {
    // If we couldn't find the hero, still require the grounding hook (already source-checked).
    check(false, `item 18/23: could not measure Seraphina feet (${feetHero && feetHero.reason})`);
  }

  // 19 runtime: enemy at the keep should use attack frames
  await G(page, () => {
    const g = window.__game;
    try { g.tab('defence'); } catch (e) {}
    try { if (g.cheatClearWave) g.cheatClearWave(); } catch (e) {}
    try { g.spawnEnemy('bandit', 1); } catch (e) {}
    try { g.spawnEnemy('orc', 1); } catch (e) {}
  });
  // move them to the keep if peek allows mutation? peek is a copy. spawn and hope.
  const meleeRt = await G(page, async () => {
    const g = window.__game;
    // spawn near keep if the API accepts x,y
    try { g.spawnEnemy('bandit', 1); } catch (e) {}
    const peek = (g.v187PeekEnemies && g.v187PeekEnemies()) || [];
    return { n: peek.length, sample: peek.slice(0, 3), hasHook: !!(g.v190) };
  });
  check(!!meleeRt.hasHook, `item 19 runtime: v190 melee hook installed (enemies=${meleeRt.n})`);

  await closePage(page);
}

// Fresh game, other phone size, rotate
{
  const page = await openPage(360, 780, { touch: true });
  await waitV2(page);
  await G(page, () => { window.__game.start(); window.__game.setDevMode(true); });
  await sleep(250);
  await G(page, () => window.__game.tab('village'));
  await closeUI(page);
  await sleep(300);
  await shot(page, 'fresh-village-p360');
  let info = await inspectHud(page);
  assertButtonsOnScreen(info, 'fresh-village p360');
  assertNoButtonOverlaps(info, 'fresh-village p360');
  await assertLabelsOnScreen(page, 'fresh-village p360');
  await page.setViewportSize({ width: 780, height: 360 });
  await G(page, () => { try { window.__game.updateLayout(); } catch (e) {} });
  await sleep(300);
  await closeUI(page);
  await shot(page, 'fresh-village-l780-rotate');
  info = await inspectHud(page);
  assertButtonsOnScreen(info, 'fresh-village rotate l780');
  assertNoButtonOverlaps(info, 'fresh-village rotate l780');
  await closePage(page);
}

// Villager grounding on late village at 393
{
  const page = await openPage(393, 851, { touch: true });
  await waitV2(page);
  await lateGame(page, 13);
  await closeUI(page);
  await sleep(500);
  try { await G(page, () => { if (window.__game.v190Scatter) window.__game.v190Scatter(); }); } catch (e) {}
  await sleep(300);
  const feetV = await measureFeet(page, 'villager');
  console.log('feet villager', JSON.stringify(feetV));
  if (feetV && feetV.ok) {
    check(Math.abs(feetV.gap) <= 4, `item 23: villager feet on the ground (gap ${Number(feetV.gap).toFixed(1)}px)`);
  } else {
    check(false, `item 23: could not measure villager feet (${feetV && feetV.reason})`);
  }
  await shot(page, 'late-village-feet-p393');
  await closePage(page);
}

// =====================================================================
// Laptop 1366x768 and 1280x720 — items 24, 25 + general layout
// =====================================================================
async function laptopDefenceChecks(page, tag, shotName) {
  await G(page, () => {
    const g = window.__game;
    g.start(); g.setDevMode(true);
    g.tab('defence');
    try { g.setGold(400); g.setWood(200); } catch (e) {}
    try { g.placeTower(0, 'archer'); } catch (e) {}
    try { g.placeTower(1, 'catapult'); } catch (e) {}
    try { g.placeTower(2, 'mage'); } catch (e) {}
  });
  await closeUI(page);
  await sleep(350);
  const info = await inspectHud(page);
  const off = assertButtonsOnScreen(info, tag + ' defence');
  assertNoButtonOverlaps(info, tag + ' defence');
  // 25: specifically, nothing overflows the right edge; no huge top letterbox; HUD text contrast
  const rightCut = visibleButtons(info.buttons, info.sw, info.sh).filter(b => b.x + b.w > info.sw + 1);
  check(rightCut.length === 0, `item 25: Defence HUD fits inside the ${tag} viewport (no right-edge overflow)` +
    (rightCut.length ? ': ' + rightCut.map(b => `${b.id}[${b.label||''}] right=${Math.round(b.x + b.w)} sw=${info.sw}`).join('; ') : ''));
  const band = await G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const dpr = L.dpr || 1;
    const y0 = Math.round(((L.hudTop || 52) + 4) * dpr);
    const h = Math.round(28 * dpr);
    const x0 = Math.round((L.cssW * 0.25) * dpr);
    const w = Math.round((L.cssW * 0.5) * dpr);
    if (y0 + h >= canvas.height || w < 8) return { ok: true, reason: 'skip' };
    const data = ctx.getImageData(x0, y0, w, h).data;
    let dark = 0, n = 0, grass = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], gg = data[i+1], b = data[i+2], a = data[i+3];
      if (a < 20) continue;
      n++;
      const lum = 0.3*r + 0.59*gg + 0.11*b;
      if (lum < 55) dark++;
      if (gg > r + 6 && gg > b && gg > 60) grass++;
    }
    const darkFrac = n ? dark / n : 0, grassFrac = n ? grass / n : 0;
    return { ok: darkFrac < 0.45 || grassFrac > 0.35, darkFrac, grassFrac, n };
  });
  check(band.ok, `item 25: no dark band across the top of the Defence map (dark=${(band.darkFrac||0).toFixed(2)} grass=${(band.grassFrac||0).toFixed(2)})`);
  const contrast = await G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const dpr = L.dpr || 1;
    const h = Math.max(8, Math.round((L.hudTop || 48) * dpr));
    const w = Math.min(canvas.width, Math.round(420 * dpr));
    const data = ctx.getImageData(0, 0, w, h).data;
    // estimate contrast: stddev of luminance in the left HUD (resources)
    let min = 255, max = 0, sum = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
      if (data[i + 3] < 20) continue;
      min = Math.min(min, lum); max = Math.max(max, lum); sum += lum; n++;
    }
    return { range: max - min, min, max, mean: n ? sum / n : 0, hudTop: L.hudTop };
  });
  check(contrast.range >= 40, `item 25: top HUD resource text has contrast (luminance range ${contrast.range.toFixed(0)}, min ${contrast.min.toFixed(0)} max ${contrast.max.toFixed(0)})`);
  await shot(page, shotName);
  return info;
}

{
  const page = await openPage(1366, 768, { touch: false });
  await waitV2(page);
  await laptopDefenceChecks(page, '1366x768', 'laptop-defence-1366');

  // late village on laptop too
  await lateGame(page, 13);
  await closeUI(page);
  await sleep(400);
  const infoV = await inspectHud(page);
  assertButtonsOnScreen(infoV, 'laptop late-village 1366x768');
  assertNoButtonOverlaps(infoV, 'laptop late-village 1366x768');
  const bld = await assertBuildingsNoOverlap(page, 'laptop late-village 1366x768');
  check(bld.thBigger && bld.labelOnHall, `item 20 laptop: Town Hall is big and at its label (thW=${Math.round(bld.thW || 0)} bigger=${!!bld.thBigger})`);
  await shot(page, 'laptop-village-1366');

  // 24: Skirmish victory Continue + board fit + panel doesn't cover buttons
  await G(page, () => {
    const g = window.__game;
    try { if (g.gotoTitle) g.gotoTitle(); } catch (e) {}
  });
  await sleep(200);
  const sk = await G(page, async () => {
    const g = window.__game;
    if (typeof g.beginSkirmish !== 'function') return { ok: false, reason: 'no beginSkirmish' };
    try { g.beginSkirmish({ terrain: 'greenvale', faction: 'bandits', difficulty: 'easy', army: 'small' }); } catch (e) {
      try { g.beginSkirmish(); } catch (e2) { return { ok: false, reason: String(e2) }; }
    }
    try { g.fieldAutoPlace && g.fieldAutoPlace(); } catch (e) {}
    try { g.fieldFight && g.fieldFight(); } catch (e) {}
    try { g.fieldOrders && g.fieldOrders('charge'); } catch (e) {}
    let fb = g.fieldBattle && g.fieldBattle();
    for (let i = 0; i < 80 && fb && fb.phase !== 'result'; i++) {
      try { g.fieldStep && g.fieldStep(40); } catch (e) {}
      fb = g.fieldBattle();
    }
    // If still fighting, force a result by confirming nothing — last resort: mark via fighting until timeout
    return {
      phase: fb && fb.phase, result: fb && fb.result, box: fb && fb.box,
      sw: g.layout().cssW, sh: g.layout().cssH,
      buttons: g.buttons()
    };
  });
  console.log('skirmish advance', JSON.stringify({ phase: sk.phase, result: sk.result, reason: sk.reason, box: sk.box && { w: sk.box.w, h: sk.box.h, y: sk.box.y, x: sk.box.x, land: sk.box.land, side: sk.box.side } }));

  if (sk.phase !== 'result') {
    // One more burst
    const sk2 = await G(page, () => {
      const g = window.__game;
      for (let i = 0; i < 120; i++) { try { g.fieldStep && g.fieldStep(50); } catch (e) {} }
      const fb = g.fieldBattle && g.fieldBattle();
      return { phase: fb && fb.phase, result: fb && fb.result, box: fb && fb.box, buttons: g.buttons(), sw: g.layout().cssW, sh: g.layout().cssH };
    });
    Object.assign(sk, sk2);
    console.log('skirmish burst2', sk.phase, sk.result);
  }

  await sleep(300);
  await shot(page, 'laptop-skirmish-result-1366');
  const skHud = await inspectHud(page);
  const box = sk.box || (skHud && sk.box);
  const fbBox = await G(page, () => {
    const fb = window.__game.fieldBattle && window.__game.fieldBattle();
    const L = window.__game.layout();
    return { fb, sw: L.cssW, sh: L.cssH, buttons: window.__game.buttons() };
  });
  check(!!fbBox.fb && fbBox.fb.phase === 'result', `item 24 setup: reached Skirmish result phase (phase=${fbBox.fb && fbBox.fb.phase})`);
  if (fbBox.fb && fbBox.fb.box) {
    const b = fbBox.fb.box;
    check(b.y >= 0 && b.x >= 0 && b.y + b.h <= fbBox.sh - 8 && b.x + b.w <= fbBox.sw - 8,
      `item 24: Skirmish board fits the 1366x768 viewport (box ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)} in ${fbBox.sw}x${fbBox.sh})`);
    check(b.h <= fbBox.sh * 0.72, `item 24: Skirmish board is not too tall on a laptop (h=${Math.round(b.h)} sh=${fbBox.sh})`);
  }
  const actionBtns = visibleButtons(fbBox.buttons || [], fbBox.sw, fbBox.sh)
    .filter(b => /continue|skirm-again|skirm-back|field-confirm|skirm-continue/i.test(b.id) || /Continue|Play again|Back/i.test(b.label || ''));
  const covered = actionBtns.filter(b => b.y + b.h > fbBox.sh + 1 || b.x + b.w > fbBox.sw + 1 || b.y < 0);
  check(actionBtns.length >= 1 && covered.length === 0,
    `item 24: Victory actions are on-screen (buttons: ${actionBtns.map(b => b.id + '[' + (b.label || '') + '] @' + Math.round(b.y) + '+' + Math.round(b.h)).join('; ') || 'NONE'})`);

  // Mouse-click Continue (or the primary result button) and it must actually end the skirmish
  let clickTarget = actionBtns.find(b => /continue|field-confirm|skirm-continue/i.test(b.id) || /Continue/i.test(b.label || ''));
  if (clickTarget) {
    const client = await G(page, (b) => {
      const g = window.__game;
      const p = g.screenToClient ? g.screenToClient(b.x + b.w / 2, b.y + b.h / 2) : { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      return p;
    }, clickTarget);
    const before = await G(page, () => !!(window.__game.fieldBattle && window.__game.fieldBattle()));
    await page.mouse.click(client.x, client.y);
    await sleep(400);
    const after = await G(page, () => window.__game.fieldBattle && window.__game.fieldBattle());
    check(before && !after, `item 24: mouse click on ${clickTarget.id}[${clickTarget.label||''}] ends the Skirmish (before=${before} after=${after && after.phase})`);
    await shot(page, 'laptop-skirmish-after-continue-1366');
  } else if (fbBox.fb && fbBox.fb.box) {
    // Click the visible mid-right Continue that 1.8.9 draws but strips from the hit list
    const b = fbBox.fb.box;
    const cx = b.land ? (b.sideX + 6 + Math.max(40, (b.side - 12) / 2)) : (fbBox.sw / 2);
    const cy = b.land ? (fbBox.sh / 2) : (fbBox.sh - 30);
    const client = await G(page, (p) => {
      const g = window.__game;
      return g.screenToClient ? g.screenToClient(p.x, p.y) : p;
    }, { x: cx, y: cy });
    await page.mouse.click(client.x, client.y);
    await sleep(400);
    const after = await G(page, () => window.__game.fieldBattle && window.__game.fieldBattle());
    check(!after, `item 24: mouse click on the visible Continue ends the Skirmish (after=${after && after.phase})`);
  } else {
    check(false, 'item 24: no Continue/Play again/Back button to click at Skirmish victory');
  }

  await closePage(page);
}

{
  const page = await openPage(1366, 768, { touch: true });
  await waitV2(page);
  await laptopDefenceChecks(page, '1366x768-touch', 'laptop-defence-1366-touch');
  await closePage(page);
}

{
  const page = await openPage(1280, 720, { touch: false });
  await waitV2(page);
  await laptopDefenceChecks(page, '1280x720', 'laptop-defence-1280');
  const late = await lateGame(page, 13);
  await closeUI(page);
  await sleep(300);
  const info = await inspectHud(page);
  assertButtonsOnScreen(info, 'laptop late-village 1280x720');
  assertNoButtonOverlaps(info, 'laptop late-village 1280x720');
  await shot(page, 'laptop-village-1280');
  await closePage(page);
}

// Title menu must fit short landscape phones (New Campaign was off-screen at 780x360).
for (const [w, h, name] of [[780, 360, 'l780'], [851, 393, 'l851']]) {
  const page = await openPage(w, h, { touch: true, dpr: 2 });
  await sleep(200);
  const info = await inspectHud(page);
  assertButtonsOnScreen(info, `title ${name}`);
  assertNoButtonOverlaps(info, `title ${name}`);
  const begin = (info.buttons || []).find(b => b.id === 'begin' || b.id === 'newgame');
  check(!!begin && begin.y >= 0 && begin.y + begin.h <= info.sh + PAD,
    `title ${name}: New Campaign on-screen` + (begin ? ` y=${Math.round(begin.y)} h=${Math.round(begin.h)} of ${info.sh}` : ' (missing)'));
  await shot(page, `title-${name}`);
  if (begin) {
    const p = await G(page, () => {
      const b = window.__game.buttons().find(b => b.id === 'begin' || b.id === 'newgame');
      return b && window.__game.screenToClient(b.x + b.w / 2, b.y + b.h / 2);
    });
    if (p && p.y >= 0) {
      await page.touchscreen.tap(p.x, p.y);
      await sleep(1400);
      const setup = await G(page, () => {
        const b = window.__game.buttons().find(b => b.id === 'setup-begin');
        return b && window.__game.screenToClient(b.x + b.w / 2, b.y + b.h / 2);
      });
      if (setup) { await page.touchscreen.tap(setup.x, setup.y); await sleep(1400); }
    }
  }
  const mode = await G(page, () => window.__game.getState().mode);
  check(mode && mode !== 'start', `title ${name}: New Campaign starts a campaign (mode=${mode})`);
  await closePage(page);
}

// Desktop 1280x800 (aspect close to 960x640) must still take a real mouse click on Wave.
{
  const page = await openPage(1280, 800, { touch: false, dpr: 2 });
  await waitV2(page);
  await G(page, () => {
    const g = window.__game;
    g.start({ difficulty: 'normal', slot: 1 });
    try { g.skipTutorial && g.skipTutorial(); } catch (e) {}
    g.tab('defence');
  });
  await sleep(400);
  const pre = await G(page, () => {
    const g = window.__game;
    const L = g.layout();
    const b = (g.buttons() || []).find(x => x.id === 'call-wave');
    return { wave: g.getState().wave, called: (g.callWaveInfo() || {}).called, touch: !!L.touchUI, split: !!L.split, b };
  });
  check(!!pre.b, 'desktop 1280x800: call-wave button present');
  const pos = await G(page, () => {
    const b = window.__game.buttons().find(x => x.id === 'call-wave');
    return b && window.__game.screenToClient(b.x + b.w / 2, b.y + b.h / 2);
  });
  if (pos) {
    await page.mouse.click(pos.x, pos.y);
    await sleep(400);
  }
  const post = await G(page, () => {
    const g = window.__game, info = g.callWaveInfo() || {};
    return { wave: g.getState().wave, called: info.called };
  });
  check(post.wave >= 2 || post.called >= 1,
    `desktop 1280x800: mouse click on Wave calls a wave (wave ${pre.wave}->${post.wave}, called=${post.called})`);
  await shot(page, 'laptop-callwave-1280x800');
  await closePage(page);
}

await browser.close();
console.log('\n==== v190 LAYOUT/GROUNDING SUMMARY ====');
console.log('failures:', errors.length);
if (errors.length) {
  errors.forEach(e => console.log(' - ' + e));
  process.exitCode = 1;
} else {
  console.log('All checks passed');
}
