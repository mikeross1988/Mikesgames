// DOM rendering. Reads game state; never ticks it. Cards are built once, then only text is updated.
import * as G from '../logic/game.ts';
import * as P from '../logic/projects.ts';
import * as E from '../logic/events.ts';
import * as FX from '../logic/fx.ts';
import * as TQ from '../logic/toastq.ts';
import versionData from '../data/version.json' with { type: 'json' };
import { fmt, fmtDuration } from '../logic/format.ts';
import { ICONS } from './isoart.ts';
import tradesData from '../data/trades.json' with { type: 'json' };
import infoData from '../data/info.json' with { type: 'json' };
import linesData from '../data/lines.json' with { type: 'json' };

const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, cls?: string, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const TRADES = Object.fromEntries(tradesData.map((t) => [t.id, t]));
const UP_ICON: Record<string, string> = { gauges: 'icon_gauge' }; // pixel art where an emoji isn't real gear
function btn(act: string, id: string, main: string) {
  const b = el('button') as HTMLButtonElement;
  b.type = 'button'; b.dataset.act = act; b.dataset.id = id;
  b.append(el('span', 'btn-main', main), el('span', 'btn-sub', ''));
  return b;
}
function infoBtn(key: string, label: string) {
  const b = el('button', 'info-btn', 'ⓘ') as HTMLButtonElement;
  b.type = 'button'; b.dataset.info = key; b.setAttribute('aria-label', 'About ' + label);
  return b;
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; // 1px transparent: never a broken-image icon
function pix(name: string, cls = 'picon') {
  const i = el('img', cls) as HTMLImageElement;
  i.src = ICONS[name] || BLANK; i.alt = ''; i.width = 40; i.height = 40;
  return i;
}

export function build() {
  const jobs = $('jobs'), ups = $('upgrades'), cl = $('clients');
  jobs.textContent = ''; ups.textContent = ''; cl.textContent = '';
  // v0.5 (Mike): the board is the four trades. Hire by trade, train up the ranks; clients feed each trade its work.
  for (const j of G.JOBS) {
    const tr = TRADES[j.id];
    const c = el('div', 'card trade-card'); c.dataset.id = j.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', j.name), el('div', 'card-tag', j.tag), el('div', 'ranks', ''));
    top.append(pix(j.icon), tx, infoBtn('job:' + j.id, j.name));
    const info = el('div', 'card-info techs', '');
    const chips = el('div', 'chips');
    for (const w of G.crewWork(j.id)) {
      const ch = el('span', 'chip'); ch.dataset.w = w.id;
      ch.append(el('span', 'chip-main', `${w.emoji} ${w.short}`), el('span', 'chip-why', ''));
      chips.append(ch);
    }
    if (!G.crewWork(j.id).length) chips.append(el('span', 'chip on elec-note', '🏗️ GC projects only: FA panel installs and relocations, emergency lighting installs'));
    const bar = el('div', 'bar'); bar.append(el('i'));
    if (!G.crewWork(j.id).length) bar.style.display = 'none';
    const row = el('div', 'btns');
    if (j.tapLabel) row.append(btn('tap', j.id, j.tapLabel));
    row.append(btn('hire', j.id, G.hasLadder(j.id) ? 'Hire apprentice' : 'Hire tech'));
    if (G.crewWork(j.id).length) row.append(btn('send', j.id, 'Send out'));
    const crewList = G.hasLadder(j.id) ? el('div', 'crew-list') : null; // v0.6.0 final: the crew as named people
    c.append(top, info, ...(crewList ? [crewList] : []), chips, bar, row);
    if (G.hasLadder(j.id)) { // Extinguisher is just techs: no training row
      const row2 = el('div', 'btns train-row');
      row2.append(btn('train', j.id + ':1', 'Train → ' + (tr?.ranks?.[1] ?? 'credentialed')), btn('train', j.id + ':2', 'Make senior'));
      c.append(row2);
    }
    jobs.append(c);
  }
  for (const cdef of G.CLIENTS) {
    const c = el('div', 'card'); c.dataset.id = cdef.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', cdef.name), el('div', 'card-tag', cdef.bonusText), el('div', 'svc', cdef.services.map((id) => G.workDef(id)?.emoji ?? '').join(' ')));
    top.append(el('div', 'icon', cdef.icon), tx);
    c.append(top, el('div', 'card-info cstatus', ''));
    cl.append(c);
  }
  for (const u of G.UPGRADES) {
    const c = el('div', 'card'); c.dataset.id = u.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', u.name), el('div', 'card-tag', u.desc));
    top.append(UP_ICON[u.id] ? pix(UP_ICON[u.id]) : el('div', 'icon', u.icon), tx);
    if (u.id === 'manager') top.append(infoBtn('manager', u.name));
    const row = el('div', 'btns');
    row.append(btn('upgrade', u.id, u.kind === 'auto' || u.kind === 'autotap' ? 'Hire staff' : 'Upgrade'));
    c.append(top, el('div', 'card-info lvl', ''), row);
    if (u.id === 'manager') {
      const st = el('div', 'mgr-status', 'Not hired yet'); st.id = 'mgr-status';
      const note = el('div', 'card-tag', ''); note.id = 'mgr-note';
      c.append(st, note);
    }
    ups.append(c);
  }
  ($('mike-img') as HTMLImageElement).src = ICONS.mike_neutral || '';
  ($('title-img') as HTMLImageElement).src = ICONS.mike_neutral || '';
  ($('tut-img') as HTMLImageElement).src = ICONS.mike_neutral || '';
  ($('bubble-img') as HTMLImageElement).src = ICONS.mike_smug || ICONS.mike_neutral || '';
  setText($('title-tag'), linesData.title.tag);
  setText($('title-ask'), (linesData.title as any).ask || '');
  setText($('title-howto'), (linesData.title as any).howto || 'Watch how to play');
  // Kelly: the footer showed a hard-coded old version. Both labels now come from version.json.
  setText($('version'), `Fire Protection Idle v${versionData.version} · saves on this phone`);
  document.querySelectorAll('.ver').forEach((e) => setText(e, 'v' + versionData.version));
  $('toast').addEventListener('click', dismissToast);
  $('bubble').addEventListener('click', () => { clearTimeout(bubbleTimer); $('bubble').classList.remove('show'); });
}

/** Which person a ladder card's Train buttons act on (tap a name to pick; default: next in line). UI-only. */
export const picked: Record<string, number | undefined> = {};
export function pick(id: string, i: number) { picked[id] = picked[id] === i ? undefined : i; }
const crewKey: Record<string, string> = {};
function renderCrew(c: Element, s: G.GameState, id: string) {
  const list = c.querySelector('.crew-list'); if (!list) return;
  const ppl = G.people(s, id);
  if (picked[id] != null && !(picked[id]! < ppl.length && ppl[picked[id]!].rank < 2)) picked[id] = undefined;
  const key = ppl.map((p) => p.rank).join('') + '|' + (picked[id] ?? '');
  if (crewKey[id] === key) return;
  crewKey[id] = key;
  list.textContent = '';
  if (!ppl.length) { list.append(el('span', 'crew-empty', 'No one yet. Hire an apprentice, then train him up.')); return; }
  for (const p of ppl) {
    const b = el('button', `person r${p.rank}${picked[id] === p.i ? ' pick' : ''}`, (p.rank === 2 ? '⭐ ' : p.rank === 1 ? '🎓 ' : '') + p.label) as HTMLButtonElement;
    b.type = 'button'; b.dataset.act = 'pick'; b.dataset.id = id + ':' + p.i;
    b.setAttribute('aria-pressed', String(picked[id] === p.i));
    list.append(b);
  }
}
function setSub(b: Element | null, text: string, disabled: boolean) {
  if (!b) return;
  (b as HTMLButtonElement).disabled = disabled;
  const sub = b.querySelector('.btn-sub'); if (!sub) return;
  if (sub.textContent !== text) sub.textContent = text;
}
function setText(e: Element | null, t: string) { if (e && e.textContent !== t) e.textContent = t; }
function setImg(id: string, name: string) { const i = $(id) as HTMLImageElement; const src = ICONS[name] || BLANK; if (i.dataset.n !== name) { i.src = src; i.dataset.n = name; } }
const starStr = (v: number) => '★' + v.toFixed(1);

export function render(s: G.GameState, nowMs: number) {
  placeSoon();
  const bk = G.books(s);
  setText($('cash'), '$' + fmt(s.cash));
  setText($('rate'), '$' + fmt(bk.net) + '/s');
  const nx = G.nextClient(s);
  setText($('rep'), `⭐ ${fmt(s.rep)} rep` + (nx ? ` · next: ${nx.name} at ${fmt(nx.rep)}` : ' · every client won') + ` · ${starStr(G.avgStars(s))}`);
  const gd = G.gameDay(s);
  const fl = G.fridayLevel(s, nowMs);
  setText($('calendar'), `📅 Day ${gd.day + 1} · ${gd.name}${fl === 2 ? ' (double Friday!)' : ''} · ${G.seasonOf(nowMs).label}`);
  const costs = bk.payroll + bk.wear + bk.tax;
  setText($('costs'), `🧾 −$${fmt(costs)}/s costs`);
  const sp = $('speed'); setText(sp, s.speed + 'x'); sp.classList.toggle('fast', s.speed > 1);
  const speed = G.speedMult(s);
  let waiting = 0;
  for (const j of G.JOBS) {
    const c = document.querySelector(`#jobs .card[data-id="${j.id}"]`)!;
    const st = s.jobs[j.id], tr = TRADES[j.id];
    const q = (a: string, id = j.id) => c.querySelector(`[data-act="${a}"][data-id="${id}"]`) as HTMLElement;
    const n = G.rankCounts(s, j.id);
    const ladder = G.hasLadder(j.id);
    const names = (tr?.ranks ?? ['Apprentice', 'Credentialed', 'Senior']) as string[];
    const cap = G.crewCap(s, j.id);
    setText(c.querySelector('.ranks'), ladder ? `Crew ${st.techs}/${cap} · ${n[0]} ${names[0]} · ${n[1]} ${names[1]} · ${n[2]} ${names[2]}` : `${n[0]}/${cap} ${n[0] === 1 ? 'tech' : 'techs'}`);
    if (ladder) renderCrew(c, s, j.id);
    const fed = G.fedWork(s, j.id);
    const isElec = !G.crewWork(j.id).length;
    const idle = isElec ? 0 : G.idleTechs(s, j.id);
    waiting += idle;
    c.classList.toggle('locked', !isElec && !fed.length);
    if (isElec) {
      const busy = s.gc ? (s.gc.pulled?.[j.id] || 0) : 0;
      setText(c.querySelector('.techs'), `Crew: ${st.techs}` + (busy ? ` · ${busy} on a GC project` : ' · ready for GC projects'));
    } else if (!fed.length) {
      const first = G.CLIENTS.find((cl) => cl.services.some((id) => G.workDef(id)?.crew === j.id));
      setText(c.querySelector('.techs'), `Crew: ${st.techs} · 🔒 no work yet: win ${first?.name ?? 'a client'} (⭐ ${fmt(first ? G.clientRepNeeded(first.id) : 0)} rep)`);
    } else {
      setText(c.querySelector('.techs'), `Crew: ${st.techs} · out ${st.out} · $${fmt(G.jobRate(s, j.id))}/s`);
    }
    const work = G.workingByRank(s, j.id);
    for (const w of G.crewWork(j.id)) {
      const ch = c.querySelector(`.chip[data-w="${w.id}"]`)!;
      const isFed = fed.some((f) => f.id === w.id);
      const hasRank = n.slice(w.minRank).reduce((a, b) => a + b, 0) > 0;
      const working = work.slice(w.minRank).reduce((a, b) => a + b, 0) > 0;
      const buyer = G.CLIENTS.find((cl) => cl.services.includes(w.id));
      const rn = names[w.minRank];
      const why = !isFed ? `needs ${buyer?.name ?? 'a client'}` : !hasRank ? (w.minRank === 0 ? 'hire an apprentice' : `needs ${/^[AEIOU]/i.test(rn) ? 'an' : 'a'} ${rn}`) : '';
      ch.className = 'chip ' + (!isFed ? 'off' : !hasRank ? 'rank' : working ? 'on' : 'idle');
      setText(ch.querySelector('.chip-why'), why ? ' · ' + why : '');
    }
    if (j.tapLabel) { const tv = G.tapValue(s, j.id); setSub(q('tap'), tv > 0 ? '+$' + fmt(tv) : 'no clients yet', !(tv > 0)); }
    const hc = G.hireCost(s, j.id);
    setSub(q('hire'), hc === Infinity ? (st.techs >= cap ? `Crew full ${st.techs}/${cap}` : 'Max crew') : '$' + fmt(hc), !(hc <= s.cash));
    if (!isElec) setSub(q('send'), idle > 0 ? idle + ' waiting' : 'none waiting', idle <= 0);
    if (ladder) for (const r of [1, 2]) {
      const tc = G.trainCost(s, j.id, r);
      setSub(q('train', j.id + ':' + r), tc === Infinity ? (r === 1 ? 'no apprentice' : `no ${names[1]}`) : '$' + fmt(tc), !(tc <= s.cash));
      const who = G.nextInLine(s, j.id, r, picked[j.id]);
      const nm = who >= 0 ? G.techName(j.id, who) : '';
      setText(q('train', j.id + ':' + r)?.querySelector('.btn-main') ?? null, r === 1 ? (nm ? `Train ${nm} → ${names[1]}` : `Train → ${names[1]}`) : (nm ? `Make ${nm} senior` : 'Make senior'));
    }
    const top = fed[fed.length - 1];
    const cycle = Math.max(3, (top?.seconds ?? 6) / speed);
    const frac = st.out > 0 && !isElec ? ((nowMs / 1000) % cycle) / cycle : 0;
    ((c.querySelector('.bar i')) as HTMLElement).style.width = (frac * 100).toFixed(0) + '%';
  }
  const sa = $('sendall') as HTMLButtonElement;
  sa.disabled = waiting <= 0;
  setText(sa.querySelector('.btn-sub'), waiting > 0 ? `${waiting} waiting` : 'all out');
  for (const cdef of G.CLIENTS) {
    const c = document.querySelector(`#clients .card[data-id="${cdef.id}"]`)!;
    const open = s.clients[cdef.id];
    c.classList.toggle('locked', !open);
    setText(c.querySelector('.cstatus'), open ? `✅ Client · ${starStr(E.stars(s, cdef.id))} · covered ${Math.round(E.coverage(s, cdef.id) * 100)}%` : `🔒 Needs ⭐ ${fmt(cdef.rep)} rep (${Math.min(99, Math.floor((s.rep / Math.max(1, cdef.rep)) * 100))}%)`);
  }
  for (const u of G.UPGRADES) {
    const c = document.querySelector(`#upgrades .card[data-id="${u.id}"]`)!;
    const lv = s.upgrades[u.id] || 0;
    const req = u.requires && !G.upgradeAvailable(s, u.id) && lv < u.maxLevel ? G.upgradeDef(u.requires)! : null;
    setText(c.querySelector('.lvl'), u.maxLevel === 1 ? (lv ? 'Owned' : req ? `Needs ${req.name} first` : 'Not owned') : `Level ${lv}/${u.maxLevel}`);
    const cost = G.upgradeCost(s, u.id);
    setSub(c.querySelector('button[data-act]'), cost === Infinity ? (u.maxLevel === 1 ? 'Owned' : 'Maxed') : req ? 'Locked' : '$' + fmt(cost), !(cost <= s.cash) || !!req);
  }
  // rush row (always present so the page never jumps)
  const rb = document.querySelector('#rush [data-act="rush"]') as HTMLButtonElement;
  const r = s.rush;
  if (r) {
    const jd = G.jobDef(r.job)!;
    setText($('rush-text'), `📞 ${r.title || jd.name}! +$${fmt(G.rushBonus(s, r.job))}`);
    setSub(rb, `Respond ${r.taps}/${r.need}`, false);
    ($('rush-bar') as HTMLElement).style.width = Math.max(0, (r.left / G.BALANCE.rush.timeLimit) * 100).toFixed(0) + '%';
    $('rush').classList.add('active');
  } else {
    setText($('rush-text'), '📞 Phone is quiet. Rush calls pay a bonus.');
    setSub(rb, 'Respond', true);
    ($('rush-bar') as HTMLElement).style.width = '0%';
    $('rush').classList.remove('active');
  }
  setText($('mike-stat'), `Days ruined: ${s.daysRuined} (Fridays: ${s.fridaysRuined})`);
  const box = $('mike-call');
  const m = s.mike;
  if (m) {
    const elapsed = m.duration - m.left;
    const ranting = !!(m.rant && elapsed >= m.rantAt);
    box.classList.add('active');
    box.classList.toggle('ranting', ranting);
    box.classList.toggle('choosing', m.choice == null);
    setImg('mike-img', ranting ? 'mike_rant' : m.signature ? 'mike_smug' : m.choice == null ? 'mike_annoyed' : 'mike_neutral');
    setText($('mike-title'), m.choice == null ? `📞 ${m.title}` : `📞 ${m.title} — Mike is on it`);
    setText($('mike-line'), m.choice == null ? `Talk the super through it, or send Mike? (${Math.ceil(Math.max(0, m.choiceLeft))}s)` : m.quip);
    setText($('mike-rant'), ranting && m.rant ? `📻 ${m.rant}` : '');
    setText($('mike-morale'), ranting ? `Office morale −${G.MIKE.moraleHit}` : '');
    ($('mike-bar') as HTMLElement).style.width = Math.max(0, (m.left / Math.max(0.01, m.duration)) * 100).toFixed(0) + '%';
  } else {
    box.classList.remove('active', 'ranting', 'choosing');
    setText($('mike-title'), ''); setText($('mike-line'), ''); setText($('mike-rant'), ''); setText($('mike-morale'), '');
    ($('mike-bar') as HTMLElement).style.width = '0%';
  }
  // GC projects (panel always present: idle line when nothing is on)
  const gc = $('gc'), gb = $('gc-btns');
  gc.classList.remove('idle');
  if (s.gcOffer) {
    const o = s.gcOffer;
    const crew = Object.entries(o.crew && Object.keys(o.crew).length ? o.crew : { [o.trade]: o.techs });
    const need = crew.map(([t, k]) => `${k} ${TRADES[t]?.short ?? t}`).join(' + ');
    gc.classList.add('offer');
    setText($('gc-head'), `🏗️ ${o.gc}: ${o.name}`);
    setText($('gc-line'), `"${o.pitch}" Needs ${need} for ${fmtDuration(o.seconds)} · pays $${fmt(o.pay)}`);
    gb.style.display = '';
    const ok = P.canAccept(s);
    const short = crew.filter(([t, k]) => P.tradeTechs(s, t) < k).map(([t, k]) => `${k} ${TRADES[t]?.short ?? t}`).join(' + ');
    setSub(gb.querySelector('[data-act="gc-accept"]'), ok ? 'crew ready' : `need ${short}`, !ok);
    setSub(gb.querySelector('[data-act="gc-decline"]'), `${Math.ceil(o.left)}s left`, false);
    ($('gc-bar') as HTMLElement).style.width = Math.max(0, (o.left / G.BALANCE.projects.offerSeconds) * 100).toFixed(0) + '%';
  } else if (s.gc) {
    gc.classList.remove('offer');
    setText($('gc-head'), `🏗️ On the job: ${s.gc.offer.name}`);
    setText($('gc-line'), `${s.gc.offer.techs} techs tied up · $${fmt(s.gc.offer.pay)} when done · ${Math.ceil(s.gc.left)}s`);
    gb.style.display = 'none';
    ($('gc-bar') as HTMLElement).style.width = Math.max(0, (1 - s.gc.left / s.gc.offer.seconds) * 100).toFixed(0) + '%';
  } else {
    gc.classList.remove('offer');
    setText($('gc-head'), '🏗️ GC projects');
    setText($('gc-line'), 'Quiet. GCs call with one-off jobs.');
    gb.style.display = 'none';
    gc.classList.add('idle');
    ($('gc-bar') as HTMLElement).style.width = '0%';
  }
  const ky = $('kyle');
  if (s.kyle) {
    ky.classList.add('active');
    setText($('kyle-head'), `👻 Kyle's gone again (${G.jobDef(s.kyle.job)?.short ?? ''} crew)`);
    setText($('kyle-line'), `Last seen ${s.kyle.where}.`);
    setSub(ky.querySelector('[data-act="kyle-find"]'), `${s.kyle.taps}/${s.kyle.need}`, false);
    setSub(ky.querySelector('[data-act="kyle-fire"]'), s.kyleFireAttempts ? `tried ${s.kyleFireAttempts}x` : '', false);
    ($('kyle-bar') as HTMLElement).style.width = Math.max(0, (s.kyle.left / G.CAST.kyle.seconds) * 100).toFixed(0) + '%';
  } else ky.classList.remove('active');
  setText($('mgr-status'), G.managerStatus(s));
  setText($('mgr-note'), G.managerNote(s));
  const list = $('buy-log-list');
  const items = s.buyLog || [];
  if (list.childElementCount !== items.length || (items[0] && list.firstElementChild?.textContent !== items[0].text)) {
    list.textContent = '';
    for (const b of items) list.append(el('li', '', b.text));
  }
}

// ---------- floats (merged, capped: no tap-flood pile-up) ----------
let floats: FX.Float[] = [];
const floatEls = new Map<FX.Float, HTMLElement>();
export function floatText(text: string, x: number, y: number, emergency = false, key = text, amount = 0) {
  floats = FX.addFloat(floats, { key, amount, prefix: amount > 0 ? text : text, x, y, hot: emergency }, performance.now());
  drawFloats();
}
export function drawFloats() {
  const now = performance.now();
  floats = FX.liveFloats(floats, now);
  const layer = $('floats');
  for (const [f, e] of floatEls) if (!floats.includes(f)) { e.remove(); floatEls.delete(f); }
  for (const f of floats) {
    let e = floatEls.get(f);
    if (!e) { e = el('div', 'float'); layer.append(e); floatEls.set(f, e); }
    e.className = 'float' + (f.hot ? ' emerg' : '');
    setText(e, FX.floatText(f));
    const age = (now - f.t0) / FX.LIFE_MS;
    e.style.left = Math.max(40, Math.min(innerWidth - 40, f.x)) + 'px';
    e.style.top = (f.y - age * 60) + 'px';
    e.style.opacity = String(Math.max(0, 1 - age));
    e.style.animation = 'none';
  }
}
export const floatCount = () => $('floats').childElementCount;

// ---------- toasts (v0.5): queued, each up for its full read time (2.5 s + 60 ms/char), tap to dismiss ----------
let tq = TQ.empty();
let toastTimer: any = 0;
export function toast(text: string, key?: string) { tq = TQ.push(tq, text, performance.now(), key); paintToast(); }
function paintToast() {
  const now = performance.now();
  tq = TQ.tick(tq, now);
  const t = $('toast'), c = tq.items[0];
  clearTimeout(toastTimer);
  if (!c) { t.style.display = 'none'; t.textContent = ''; return; }
  if (t.textContent !== c.text) t.textContent = c.text;
  t.style.display = 'block';
  placeToast();
  toastTimer = setTimeout(paintToast, Math.max(16, c.until - now + 5));
}
/** v0.5.0.1: a toast never sits over a button. It keeps its usual spot (just under the header) while that is clear,
 *  otherwise it moves to the nearest strip of the screen with no visible button under it. Runs on paint, scroll and each render. */
const TOAST_TOP = 84;
export function placeToast() {
  const t = $('toast');
  if (t.style.display !== 'block') return;
  const th = t.offsetHeight, tw = t.offsetWidth, left = (innerWidth - tw) / 2, right = left + tw;
  const rects: DOMRect[] = [];
  for (const e of document.querySelectorAll('button, [data-act]')) {
    if (t.contains(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > left && r.left < right) rects.push(r);
  }
  const over = (top: number) => rects.reduce((a, r) => a + Math.max(0, Math.min(r.bottom, top + th) - Math.max(r.top, top)) * Math.max(0, Math.min(r.right, right) - Math.max(r.left, left)), 0);
  const cur = parseFloat(t.style.top) || TOAST_TOP;
  if (over(cur) === 0 && t.style.top) return; // already clear: stay put, no hopping
  let best = TOAST_TOP, bo = over(TOAST_TOP);
  for (let top = 4; bo > 0 && top + th <= innerHeight - 4; top += 4) {
    const o = over(top);
    if (o < bo || (o === bo && Math.abs(top - TOAST_TOP) < Math.abs(best - TOAST_TOP))) { best = top; bo = o; }
  }
  t.style.top = best + 'px';
}
let placeQueued = false;
const placeSoon = () => { if (placeQueued) return; placeQueued = true; requestAnimationFrame(() => { placeQueued = false; placeToast(); }); };
addEventListener('scroll', placeSoon, { passive: true });
addEventListener('resize', placeSoon);
export function dismissToast() { tq = TQ.dismiss(tq, performance.now()); paintToast(); }
export const toastInfo = () => { const c = TQ.current(tq, performance.now()); return { text: c?.text ?? '', leftMs: c ? c.until - performance.now() : 0, queued: tq.items.length }; };

export function showWelcome(lines: string[]) {
  setText($('modal-title'), 'Welcome back to the shop');
  setText($('modal-body'), lines.join('\n'));
  $('modal').style.display = 'flex';
}
export function hideModal() { $('modal').style.display = 'none'; }

export function shake() {
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch {}
  document.body.classList.remove('mike-shake');
  void document.body.offsetWidth;
  document.body.classList.add('mike-shake');
  setTimeout(() => document.body.classList.remove('mike-shake'), 450);
}

export function setChatter(line: string) { setText($('chatter'), line); }

// ---------- first-buy bubble, anchored to the tapped button ----------
let bubbleTimer: any = 0;
export function bubble(text: string, anchor: DOMRect) {
  const b = $('bubble');
  setText($('bubble-text'), text);
  b.classList.add('show'); b.classList.remove('above', 'below');
  const bw = b.offsetWidth, bh = b.offsetHeight;
  const cx = anchor.left + anchor.width / 2;
  const x = Math.max(8, Math.min(innerWidth - bw - 8, cx - bw / 2));
  const above = anchor.top - bh - 12 > 60;
  const y = above ? anchor.top - bh - 10 : anchor.bottom + 10;
  b.classList.add(above ? 'above' : 'below');
  b.style.left = x + 'px'; b.style.top = Math.max(8, Math.min(innerHeight - bh - 8, y)) + 'px';
  b.style.setProperty('--tail', Math.max(14, Math.min(bw - 14, cx - x)) + 'px');
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => b.classList.remove('show'), TQ.readMs(text) + 800); // a bit longer: it points at a button
}
export const firstBuyLine = (key: string) => (linesData.firstBuy as Record<string, string>)[key] || '';

// ---------- info cards and the menu sheet ----------
export function sheet(title: string, body: string | Node, buttons: { label: string; id?: string; on: () => void }[] = []) {
  setText($('sheet-title'), title);
  const b = $('sheet-body'); b.textContent = '';
  if (typeof body === 'string') b.textContent = body; else b.append(body);
  const row = $('sheet-btns'); row.textContent = '';
  for (const k of buttons) { const x = el('button', '', k.label) as HTMLButtonElement; x.type = 'button'; if (k.id) x.id = k.id; x.addEventListener('click', k.on); row.append(x); }
  const close = el('button', '', 'Close') as HTMLButtonElement; close.type = 'button'; close.id = 'sheet-close'; close.addEventListener('click', hideSheet); row.append(close);
  $('sheet').classList.add('show');
}
export function hideSheet() { $('sheet').classList.remove('show'); }
export function info(key: string, s: G.GameState) {
  if (key.startsWith('job:')) {
    const j = G.jobDef(key.slice(4))!;
    const tr = TRADES[j.id];
    const work = G.crewWork(j.id).map((w) => `${w.emoji} ${w.name}${w.minRank && G.hasLadder(j.id) ? ` (${tr?.ranks?.[w.minRank] ?? 'credentialed'}+)` : ''}: ${G.CLIENTS.filter((c) => c.services.includes(w.id)).map((c) => (s.clients[c.id] ? '✅ ' : '🔒 ') + c.name).join(', ')}`).join('\n');
    sheet(`${j.emoji} ${j.name}`, `${tr?.does ?? ''}\n\n${G.hasLadder(j.id) ? `${tr?.explain ?? ''}\nRanks: ${(tr?.ranks ?? []).join(' → ')}.\nCrew: ${s.jobs[j.id].techs}/${G.crewCap(s, j.id)} (room for 2 more per van tier, 12 max). Tap a name, then Train him.` : `${tr?.cred ?? ''}. No ranks: every tech does every job. Crew: ${s.jobs[j.id].techs}/${G.crewCap(s, j.id)} (+5 per van tier).`}\n\n${work || 'No recurring work: electricians go out on GC projects.'}\n\n${G.hasLadder(j.id) ? `A new apprentice bills $${fmt(G.jobRatePerTech(s, j.id))}/s while out. Licensed techs bill ${G.RANK_MULT[1]}x and seniors ${G.RANK_MULT[2]}x, and they do the bigger jobs.` : `Each tech bills $${fmt(G.jobRatePerTech(s, j.id))}/s while out.`}`);
    return;
  }
  const d = (infoData as Record<string, { title: string; body: string }>)[key];
  if (!d) return;
  let body = d.body;
  if (key === 'costs') { const b = G.books(s); body += `\n\nPer second now: billed $${fmt(b.gross)} · payroll $${fmt(b.payroll)} · wear $${fmt(b.wear)} · tax $${fmt(b.tax)} · to the bank $${fmt(b.net)}`; }
  if (key === 'calendar') { const g = G.gameDay(s); body += `\n\nToday: Day ${g.day + 1}, ${g.name}. Next day in ${fmtDuration(g.left)}.`; }
  sheet(d.title, body);
}
export function achievementsNode(s: G.GameState) {
  const box = el('div');
  for (const a of E.ACHIEVEMENTS) {
    const got = s.ach.includes(a.id);
    const r = el('div', 'ach' + (got ? '' : ' locked'));
    r.append(el('b', '', (got ? '🏆 ' : '🔒 ') + a.name), el('div', '', a.desc));
    box.append(r);
  }
  return box;
}
export function statsText(s: G.GameState) {
  const techs = G.JOBS.reduce((n, j) => n + s.jobs[j.id].techs, 0);
  const st = s.stats;
  return [`Total earned: $${fmt(s.totalEarned)}`, `Techs: ${techs}`, `Jobs by hand: ${fmt(st.taps)}`, `Rush calls taken: ${fmt(st.rushDone)}`, `GC projects done: ${fmt(st.gcDone)}`,
    `Days ruined by Mike: ${s.daysRuined} (Fridays: ${s.fridaysRuined})`, `Supers talked down: ${fmt(st.talkFixed)}`, `Ground faults found: ${fmt(st.sigDone)}`,
    `Kyle found: ${fmt(st.kyleFound)} · tried to fire him: ${s.kyleFireAttempts}`, `Inspections passed/failed: ${st.inspPass}/${st.inspFail}`, `Average review: ${starStr(G.avgStars(s))}`,
    `Achievements: ${s.ach.length}/${E.ACHIEVEMENTS.length}`].join('\n');
}

// ---------- title screen + tutorial ----------
/** v0.6 (Mike): the choice is on the title EVERY time: 'How to play' or 'Play' (first launch: 'Just start'; with a save: 'Continue'). */
export function showTitle(returning: boolean) {
  setText($('title-go'), returning ? linesData.title.continue : linesData.title.start);
  setText($('title-howto'), returning ? linesData.title.howtoAgain : linesData.title.howto);
  $('title-howto').style.display = '';
  $('title').classList.toggle('first', !returning);
  $('title').classList.add('show');
}
export function hideTitle() { $('title').classList.remove('show'); }
export const TUTORIAL = linesData.tutorial;
let hl: Element | null = null;
export function showTutorialStep(i: number): boolean {
  if (hl) { hl.classList.remove('tut-hl'); hl = null; }
  const step = TUTORIAL[i];
  if (!step) { $('tut').classList.remove('show'); document.body.classList.remove('tutoring'); return false; }
  document.body.classList.add('tutoring');
  const target = document.querySelector(step.sel);
  if (target) {
    target.classList.add('tut-hl'); hl = target;
    try { target.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch {}
  }
  setText($('tut-title'), `${step.title} (${i + 1}/${TUTORIAL.length})`);
  setText($('tut-line'), step.line);
  setText($('tut-next'), i === TUTORIAL.length - 1 ? 'Got it' : 'Next');
  $('tut').classList.add('show');
  return true;
}
export function hideTutorial() { if (hl) { hl.classList.remove('tut-hl'); hl = null; } $('tut').classList.remove('show'); document.body.classList.remove('tutoring'); }
