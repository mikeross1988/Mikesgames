import * as G from './logic/game.ts';
import * as P from './logic/projects.ts';
import * as C from './logic/cast.ts';
import * as E from './logic/events.ts';
import * as L from './logic/loop.ts';
import { serialize, deserialize, SAVE_KEY } from './logic/save.ts';
import { fmt } from './logic/format.ts';
import * as UI from './render/ui.ts';
import { initMap, drawMap, spritesReady, mapRenderInfo, resizeMap } from './render/map.ts';

// Storage that never crashes: phones can block localStorage (content:// files, private mode). Falls back to memory.
const mem: Record<string, string> = {};
function ls(): Storage | null { try { return window.localStorage; } catch { return null; } }
const store = {
  get(k: string): string | null { try { const s = ls(); if (s) return s.getItem(k); } catch {} return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
  set(k: string, v: string) { mem[k] = v; try { const s = ls(); if (s) s.setItem(k, v); } catch {} },
  del(k: string) { delete mem[k]; try { const s = ls(); if (s) s.removeItem(k); } catch {} },
};

const now = () => Date.now();
const loaded = deserialize(store.get(SAVE_KEY), now());
let state = loaded.state;
let lastSave = 0;
function saveNow() { store.set(SAVE_KEY, serialize(state)); lastSave = now(); }
// Tap floods: saving on every tap was the v0.3 freeze. Save at most once a second from input.
let saveTimer: any = 0;
function saveSoon() { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = 0; saveNow(); }, 1000); }
let renderQueued = false;
function renderSoon() { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; UI.render(state, now()); }); }

UI.build();
let knownClients = new Set(G.unlockedClients(state));
function announceUnlocks() {
  for (const id of G.unlockedClients(state)) if (!knownClients.has(id)) {
    const c = G.clientDef(id)!; const j = G.JOBS.filter((x) => x.client === id);
    UI.toast(`⭐ New client: ${c.name}!` + (j.length ? ` New work: ${j.map((x) => x.short).join(', ')}` : ''));
  }
  knownClients = new Set(G.unlockedClients(state));
}
initMap(document.getElementById('map') as HTMLCanvasElement);

let chatterAt = 0;
function tick() {
  const t = now();
  const f = L.frame(state, t);
  if (f.away) UI.showWelcome(G.awayLines(f.elapsed));
  if (f.mike?.rantStarted) UI.shake();
  if (f.mike?.ended) UI.toast(`📻 Mike: ${f.mike.ended.callback}` + (f.mike.ended.signature ? ` +$${fmt(f.mike.ended.payout)}` : ''));
  if (f.pj?.offered) UI.toast(`🏗️ ${f.pj.offered.gc} has a project for you`);
  if (f.pj?.done) UI.toast(`🏗️ ${f.pj.done.name} done! +$${fmt(f.pj.done.pay)}`);
  if (f.ky?.vanished) UI.toast("👻 Kyle's gone again. Find him?");
  if (f.ky?.back) UI.toast('🧑‍🔧 ' + f.ky.back);
  if (f.iv?.visit) UI.toast(`📝 ${G.clientDef(f.iv.visit.client)?.name}: ${f.iv.visit.passed ? 'passed!' : 'failed, fine $' + fmt(f.iv.visit.fine)} ${f.iv.visit.line}`);
  if (f.rv?.review) UI.toast(`${'★'.repeat(f.rv.review.stars)} ${G.clientDef(f.rv.review.client)?.name}: "${f.rv.review.quote}"`);
  if (!f.away && f.elapsed.seconds < 5 && t - chatterAt > 12000) { chatterAt = t; const c = C.nextChatter(state); UI.setChatter(`${c.emoji} ${c.name}: ${c.line}`); }
  if (!f.away && f.buys.length) UI.toast('Service manager bought: ' + (state.buyLog[0]?.text || f.buys[f.buys.length - 1].reason));
  for (const a of f.ach) UI.toast(`🏆 ${a.name}: ${a.desc}`);
  announceUnlocks();
  UI.render(state, t);
  if (t - lastSave > G.BALANCE.autosaveSeconds * 1000) saveNow();
}

function firstBuy(key: string, rc: DOMRect) {
  if (state.seen.includes(key)) return;
  state.seen.push(key);
  const line = UI.firstBuyLine(key);
  if (line) UI.bubble(line, rc);
}

document.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement;
  const ib = target.closest('[data-info]') as HTMLElement | null;
  if (ib) { UI.info(ib.dataset.info!, state); return; }
  const b = target.closest('button[data-act]') as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  const id = b.dataset.id!, act = b.dataset.act!;
  const rc = b.getBoundingClientRect();
  const x = rc.left + rc.width / 2, y = rc.top;
  if (act === 'tap') {
    const r = G.tap(state, id);
    if (r.earned > 0) UI.floatText(r.emergency ? '⚡ RUSH JOB! +$' : '+$', x, y, r.emergency, (r.emergency ? 'em:' : 'tap:') + id, r.earned);
    try { navigator.vibrate?.(r.emergency ? 40 : 8); } catch {}
  } else if (act === 'hire') {
    if (G.hire(state, id)) { UI.floatText('👷 +1 tech', x, y, false, 'hire:' + id); firstBuy('hire:' + id, rc); }
  } else if (act === 'send') {
    if (G.dispatch(state, id, 1) > 0) UI.floatText('🚐 Sent out', x, y, false, 'send:' + id);
  } else if (act === 'sendall') {
    const n = G.sendAll(state);
    if (n > 0) UI.floatText(`🚐 Sent ${n}`, x, y);
  } else if (act === 'rush') {
    const r = G.rushRespond(state);
    if (r.done) { UI.floatText('📞 +$', x, y, true, 'rush', r.bonus); UI.toast('Rush call done! Bonus $' + fmt(r.bonus)); }
  } else if (act === 'upgrade') {
    if (G.buyUpgrade(state, id)) { UI.floatText('⬆ ' + (G.upgradeDef(id)?.name ?? ''), x, y, false, 'up:' + id); firstBuy(id, rc); }
  } else if (act === 'mike-talk' || act === 'mike-send') {
    const r = G.mikeChoose(state, act === 'mike-talk' ? 'talk' : 'send', now());
    if (r.line) UI.toast((r.fixed ? '✅ ' : '📻 ') + r.line);
  } else if (act === 'gc-accept') {
    if (P.acceptProject(state)) UI.toast('🏗️ Crew is on it.');
  } else if (act === 'gc-decline') {
    P.declineProject(state);
  } else if (act === 'kyle-find') {
    const r = C.findKyle(state);
    if (r.found) UI.toast('🧑‍🔧 ' + r.line); else if (r.line) UI.floatText(r.line, x, y, false, 'kyle');
  } else if (act === 'kyle-fire') {
    UI.toast(C.fireKyle(state).line);
  }
  // Taps can flood (hundreds a second): coalesce those into one render per frame. Everything else renders now.
  if (act === 'tap') renderSoon(); else UI.render(state, now());
  saveSoon();
});
document.getElementById('buy-log-toggle')!.addEventListener('click', () => { document.getElementById('buy-log')!.classList.toggle('open'); });
document.getElementById('modal-ok')!.addEventListener('click', UI.hideModal);
document.getElementById('modal')!.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) UI.hideModal(); });
document.getElementById('sheet')!.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) UI.hideSheet(); });
document.getElementById('costs')!.addEventListener('click', () => UI.info('costs', state));
document.getElementById('speed')!.addEventListener('click', () => {
  const i = G.SPEEDS.indexOf(state.speed);
  G.setSpeed(state, G.SPEEDS[(i + 1) % G.SPEEDS.length]);
  UI.toast(state.speed === 1 ? 'Speed 1x' : `Speed ${state.speed}x (while the game is open)`);
  UI.render(state, now()); saveSoon();
});

function startTutorial() { state.tutorial = 0; UI.hideSheet(); UI.showTutorialStep(0); }
function tutorialNext() {
  state.tutorial = state.tutorial < 0 ? -1 : state.tutorial + 1;
  if (!UI.showTutorialStep(state.tutorial)) { state.tutorial = -1; UI.hideTutorial(); window.scrollTo(0, 0); }
  saveSoon();
}
document.getElementById('tut-next')!.addEventListener('click', tutorialNext);
document.getElementById('tut-skip')!.addEventListener('click', () => { state.tutorial = -1; UI.hideTutorial(); window.scrollTo(0, 0); saveSoon(); });

let resetArmed = 0;
function resetSave(btn: HTMLButtonElement, label: string) {
  if (!resetArmed) { resetArmed = 1; btn.textContent = 'Tap again to erase everything'; setTimeout(() => { resetArmed = 0; btn.textContent = label; }, 4000); return; }
  resetArmed = 0; btn.textContent = label;
  state = G.newGame(now(), now() >>> 0); state.tutorial = -1; saveNow(); UI.hideSheet(); UI.render(state, now());
}
document.getElementById('reset')!.addEventListener('click', (ev) => resetSave(ev.currentTarget as HTMLButtonElement, 'Reset save'));
function openMenu() {
  UI.sheet('Menu', '', [
    { label: '🏆 Achievements', on: () => UI.sheet(`Achievements (${state.ach.length}/${E.ACHIEVEMENTS.length})`, UI.achievementsNode(state)) },
    { label: '📊 Stats', on: () => UI.sheet('Stats', UI.statsText(state)) },
    { label: '❓ How to play', on: startTutorial },
    { label: '🎨 Credits', on: () => UI.sheet('Credits', 'Pixel art: made for this game with PixelLab (buildings, vans, job icons, Mike). A few icons hand-pixelled in code.\nGround, roads and trees: drawn in code.\nGame by Mike\'s shop. Not inspection advice.') },
    { label: '🗑️ Reset save', id: 'menu-reset', on: (ev?: any) => resetSave(document.getElementById('menu-reset') as HTMLButtonElement, '🗑️ Reset save') },
  ]);
}
document.getElementById('menu-btn')!.addEventListener('click', openMenu);
document.getElementById('title-go')!.addEventListener('click', () => {
  UI.hideTitle();
  if (state.tutorial >= 0) UI.showTutorialStep(state.tutorial);
});

document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else tick(); });
window.addEventListener('pagehide', saveNow);

// Test / device-check hooks (harmless in play).
(window as any).__fci = {
  get state() { return state; },
  saveNow,
  spritesReady,
  mapRenderInfo,
  resizeMap,
  floatCount: UI.floatCount,
  showTitle() { UI.showTitle(loaded.ok); },
  startTutorial() { UI.hideTitle(); startTutorial(); },
  tutorialNext,
  openMenu,
  info(k: string) { UI.info(k, state); },
  debugBubble(key = 'pickup') { const b = document.querySelector(`[data-act="upgrade"][data-id="${key}"]`) || document.querySelector('[data-act="hire"]'); UI.bubble(UI.firstBuyLine(key) || UI.firstBuyLine('hire:extinguisher'), (b as HTMLElement).getBoundingClientRect()); },
  debugShowWelcome() { UI.showWelcome(G.awayLines({ seconds: 8 * 3600, capped: true, earned: 123456789, spent: 9999999, byJob: { extinguisher: 1e6, alarm: 5e6, annual: 2e7, sprinkler: 9e7 }, hires: { alarm: 4, annual: 3 }, repGained: 4.5e6, unlocked: ['office', 'factory', 'hospital'], costs: { payroll: 3.1e7, wear: 4e6, tax: 9e6 },
    buys: [{ kind: 'hire', id: 'nfpa25a', cost: 1, reason: 'Hire NFPA 25 Annual: best return' }, { kind: 'upgrade', id: 'sprinter', cost: 1, reason: 'Buy Sprinter Van: best return' }, { kind: 'upgrade', id: 'gauges', cost: 1, reason: 'Buy Calibrated Test Gauges: best return' }] })); },
  debugShowRush(title?: string) { state.rush = { job: 'sprinkler', left: 8, need: 6, taps: 2, title: title || G.rushTitle(state, 'sprinkler') }; UI.render(state, now()); },
  debugShowMike(choosing = false) {
    if (state.jobs.extinguisher.out < 1) { state.jobs.extinguisher.techs = Math.max(1, state.jobs.extinguisher.techs); state.jobs.extinguisher.out = 1; }
    state.daysRuined = Math.max(1, state.daysRuined);
    state.fridaysRuined = Math.max(1, state.fridaysRuined);
    const dur = G.MIKE.durationSeconds;
    state.mike = {
      tech: 'Mike', title: G.MIKE.titles[0], quip: G.MIKE.quips[0], callback: G.MIKE.callbacks[0],
      rant: G.MIKE.rants[0], left: dur * 0.6, duration: dur, pulledJob: 'extinguisher',
      stormed: false, rantAt: dur * G.MIKE.rantAtFraction, payout: G.MIKE.payout, choice: choosing ? null : 'send', choiceLeft: choosing ? 6 : 0,
    };
    UI.render(state, now());
  },
  debugShowGC() { G.addRep(state, G.clientRepNeeded('plaza')); state.jobs.alarm.techs = Math.max(3, state.jobs.alarm.techs); state.jobs.alarm.out = state.jobs.alarm.techs; state.gcOffer = P.makeOffer(state, 's537_plaza'); UI.render(state, now()); },
  debugShowKyle() { if (state.jobs.extinguisher.out < 1) { state.jobs.extinguisher.techs = Math.max(2, state.jobs.extinguisher.techs); state.jobs.extinguisher.out = state.jobs.extinguisher.techs; } state.kyleIn = 0; C.tickKyle(state, 1); UI.render(state, now()); },
  debugGiveCash(n: number) { state.cash = Math.min(G.BALANCE.maxCash, state.cash + n); UI.render(state, now()); },
  debugManagerBuy() {
    state.upgrades.manager = Math.max(1, state.upgrades.manager || 0);
    state.cash = Math.max(state.cash, 5000);
    const a = G.estimatorStep(state);
    if (a) UI.toast('Service manager bought: ' + (state.buyLog[0]?.text || a.reason));
    UI.render(state, now());
  },
  debugShowBuyLog() {
    state.upgrades.manager = Math.max(1, state.upgrades.manager || 0);
    const samples = ['Used Pickup, $1.5K', 'Extinguishers, $31', 'Van Maintenance, $3.1K', 'Tools & Test Gear, $2.5K', 'Alarm Tests, $150', 'Cargo Van, $125K', 'Pro Tool Kit, $5.0K', 'Annual Alarm, $1.5K', 'Calibrated Test Gauges, $400K', 'Sprinklers, $15K', 'extra that should be dropped, $1'];
    state.buyLog = samples.slice(0, 10).map((text, i) => ({ text, cost: 1000 + i }));
    document.getElementById('buy-log')!.classList.add('open');
    UI.render(state, now());
  },
  debugLateGame() {
    for (const j of G.JOBS) { state.jobs[j.id].unlocked = true; state.jobs[j.id].techs = G.BALANCE.maxTechsPerJob - 1; state.jobs[j.id].out = G.BALANCE.maxTechsPerJob - 2; }
    for (const c of G.CLIENTS) state.clients[c.id] = true;
    state.rep = 9.99e15; knownClients = new Set(G.unlockedClients(state));
    for (const u of G.UPGRADES) state.upgrades[u.id] = u.maxLevel - 1;
    state.cash = 999_999_999_999_999_999; UI.render(state, now());
  },
};

if (loaded.ok) tick(); else { saveNow(); UI.render(state, now()); }
// Title screen on every open; the tutorial follows for new players. Skipped under automation (navigator.webdriver,
// never true on a phone) so the older UI tests can tap straight away; tests open them through the hooks above.
if (!navigator.webdriver) UI.showTitle(loaded.ok);
setInterval(tick, 100);
let lastDraw = 0;
function frame(ts: number) { if (ts - lastDraw > 33) { lastDraw = ts; drawMap(state, now()); UI.drawFloats(); } requestAnimationFrame(frame); }
requestAnimationFrame(frame);
