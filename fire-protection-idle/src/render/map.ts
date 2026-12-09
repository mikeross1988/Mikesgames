// Canvas rendering of the city map. Reads state and the clock; never ticks the game.
// Crisp on phones: the canvas backing store is native size x an INTEGER scale in device pixels,
// smoothing is off, and every sprite is drawn at whole native pixels.
import * as G from '../logic/game.ts';
import * as M from '../logic/map.ts';
import { fmt } from '../logic/format.ts';
import { CITY_ATLAS, CITY_RECTS } from './cityart.ts';

const W = M.MAP.w, H = M.MAP.h, T = M.MAP.tile;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let atlas: HTMLImageElement | null = null;
let ready = false;
let scale = 1, dpr = 1;
let layer: HTMLCanvasElement | null = null, layerKey = '';
let allInteger = true;
const lastCycle: Record<string, number> = {};
let pops: { x: number; y: number; t0: number; text: string }[] = [];
const COLORS = ['g', 's', 'o'];

export function initMap(c: HTMLCanvasElement) {
  canvas = c; ctx = c.getContext('2d');
  atlas = new Image(); atlas.onload = () => { ready = true; layerKey = ''; }; atlas.src = CITY_ATLAS;
  resizeMap();
  addEventListener('resize', resizeMap);
  addEventListener('orientationchange', resizeMap);
}
export const spritesReady = () => ready;

export function resizeMap() {
  if (!canvas) return;
  dpr = window.devicePixelRatio || 1;
  const parentW = (canvas.parentElement?.clientWidth || innerWidth) * dpr;
  const maxH = innerHeight * 0.68 * dpr;
  scale = Math.max(1, Math.floor(Math.min(parentW / W, maxH / H)));
  canvas.width = W * scale; canvas.height = H * scale;
  canvas.style.width = canvas.width / dpr + 'px';
  canvas.style.height = canvas.height / dpr + 'px';
}

function spr(g: CanvasRenderingContext2D, name: string, x: number, y: number, dw?: number, dh?: number, flip = false) {
  const r = CITY_RECTS[name]; if (!r || !atlas) return;
  const dx = Math.round(x), dy = Math.round(y);
  const w = dw ?? r[2], h = dh ?? r[3];
  if (dx !== x || dy !== y) allInteger = false;
  if (!flip) g.drawImage(atlas, r[0], r[1], r[2], r[3], dx, dy, w, h);
  else { g.save(); g.translate(dx + w, dy); g.scale(-1, 1); g.drawImage(atlas, r[0], r[1], r[2], r[3], 0, 0, w, h); g.restore(); }
}
const isRoadTile = (x: number, y: number) => M.MAP.roads.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

function building(g: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number; roof: number; wall: number }, open: boolean) {
  const cols = b.w / T, rows = b.h / T;
  for (let ry = 0; ry < rows - 1; ry++) for (let cx = 0; cx < cols; cx++) {
    const v = ry === 0 ? 't' : ry === rows - 2 ? 'b' : 'c';
    const hpos = cx === 0 ? 'l' : cx === cols - 1 ? 'r' : '';
    let k = v === 'c' ? (hpos || 'c') : v + hpos;
    if (rows - 1 === 1) k = hpos ? 't' + hpos : 't';
    spr(g, `roof${b.roof}_${k}`, b.x + cx * T, b.y + ry * T);
  }
  for (let cx = 0; cx < cols; cx++) spr(g, cx === Math.floor(cols / 2) ? 'door' : `wall${b.wall}`, b.x + cx * T, b.y + b.h - T);
  if (!open) {
    g.fillStyle = 'rgba(16,20,28,0.62)'; g.fillRect(b.x, b.y, b.w, b.h);
    g.fillStyle = '#c9ccd6'; g.fillRect(b.x + b.w / 2 - 1, b.y + b.h / 2 - 5, 3, 7); g.fillRect(b.x + b.w / 2 - 1, b.y + b.h / 2 + 4, 3, 2);
  }
}

function buildLayer(s: G.GameState) {
  layer = layer || document.createElement('canvas');
  layer.width = W; layer.height = H;
  const g = layer.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
    if (isRoadTile(x, y)) { spr(g, 'asphalt', x, y); continue; }
    let nearRoad = false;
    for (const [dx, dy] of [[T, 0], [-T, 0], [0, T], [0, -T], [T, T], [-T, -T], [T, -T], [-T, T]]) if (isRoadTile(x + dx, y + dy)) nearRoad = true;
    spr(g, nearRoad ? 'walk' : 'grass', x, y);
  }
  // centre dashes (skip intersections)
  g.fillStyle = '#e9e9e2';
  for (const r of M.MAP.roads) {
    if (r.dir === 'h') { const cy = r.y + r.h / 2 - 1; for (let x = r.x + 2; x < r.x + r.w; x += 12) if (!isRoadTile(x, r.y - 1) && !isRoadTile(x + 6, r.y - 1)) g.fillRect(x, cy, 6, 2); }
    else { const cx = r.x + r.w / 2 - 1; for (let y = r.y + 2; y < r.y + r.h; y += 12) if (!isRoadTile(r.x - 1, y) && !isRoadTile(r.x - 1, y + 6)) g.fillRect(cx, y, 2, 6); }
  }
  // a few trees on grass, deterministic
  for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
    const free = !isRoadTile(x, y) && ![M.MAP.shop, ...M.MAP.buildings].some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (free && ((x / T) * 7 + (y / T) * 3) % 11 === 0) spr(g, 'tree', x, y);
  }
  const open = new Set(G.unlockedClients(s));
  building(g, M.MAP.shop, true);
  for (const b of M.MAP.buildings) building(g, b, open.has(b.id));
}

export function drawMap(s: G.GameState, nowMs: number) {
  const g = ctx; if (!g || !canvas || !ready) return;
  const key = G.unlockedClients(s).join(',');
  if (key !== layerKey || !layer) { buildLayer(s); layerKey = key; }
  allInteger = true;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(layer!, 0, 0, W * scale, H * scale);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  const t = nowMs / 1000;
  const val = G.valueMult(s);
  const shop = M.shopCurb();
  M.fleetAt(s, t).forEach((v) => {
    const p = v.pose;
    const key = v.job + ':' + v.slot.building;
    if (lastCycle[key] != null && p.cycle > lastCycle[key]) pops.push({ x: shop.x, y: shop.y - 14, t0: t, text: '+$' + fmt(G.jobDef(v.job)!.baseValue * val) });
    lastCycle[key] = p.cycle;
    const col = COLORS[G.JOBS.findIndex((j) => j.id === v.job) % COLORS.length];
    const r = p.rect;
    if (p.facing === 'right') spr(g, `carH_${col}_a`, r.x, r.y, r.w, r.h);
    else if (p.facing === 'left') spr(g, `carH_${col}_a`, r.x, r.y, r.w, r.h, true);
    else if (p.facing === 'down') spr(g, `carV_${col}_a`, r.x, r.y, r.w, r.h);
    else spr(g, `carV_${col}_b`, r.x, r.y, r.w, r.h);
    if (v.mike) {
      g.fillStyle = '#ffd24a';
      g.fillRect(r.x + Math.round(r.w / 2) - 2, r.y - 2, 4, 3);
      g.fillStyle = '#1a1c24';
      g.fillRect(r.x + Math.round(r.w / 2) - 1, r.y - 1, 2, 2);
    }
    if (p.phase === 'work') {
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(r.x + 1, r.y - 5, r.w - 2, 4);
      g.fillStyle = '#ffd24a'; g.fillRect(r.x + 2, r.y - 4, Math.round((r.w - 4) * p.progress), 2);
    }
  });
  // crisp text at device resolution
  g.setTransform(1, 0, 0, 1, 0, 0);
  const sh = M.MAP.shop;
  g.font = `bold ${7 * scale}px monospace`; g.textAlign = 'center';
  g.fillStyle = 'rgba(20,24,30,0.8)'; g.fillRect((sh.x + 14) * scale, (sh.y + 20) * scale, 36 * scale, 10 * scale);
  g.fillStyle = '#ffd24a'; g.fillText('SHOP', (sh.x + 32) * scale, (sh.y + 28) * scale);
  pops = pops.filter((q) => t - q.t0 < 1.2).slice(-8);
  g.font = `bold ${8 * scale}px monospace`;
  for (const q of pops) { const a = 1 - (t - q.t0) / 1.2; g.fillStyle = `rgba(255,210,74,${a.toFixed(2)})`; g.fillText(q.text, q.x * scale, (q.y - (t - q.t0) * 14) * scale); }
}

export function mapRenderInfo() {
  const r = canvas!.getBoundingClientRect();
  return { scale, dpr, nativeW: W, nativeH: H, canvasW: canvas!.width, canvasH: canvas!.height, cssW: r.width, cssH: r.height, smoothing: ctx!.imageSmoothingEnabled, spritesInteger: allInteger, ready };
}
