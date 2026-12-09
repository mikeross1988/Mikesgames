// Isometric projection of the logical 2D city (map.json). Pure: no DOM. The logical map, routes, lanes and
// van spacing are unchanged (logic/map.ts); only the picture is projected. 16 logical px = one 20x10 iso tile.
import map from '../data/map.json' with { type: 'json' };
import * as G from './game.ts';
import * as M from './map.ts';

const KX = 0.625, KY = 0.3125; // 16 px tile -> 20 px wide, 10 px tall diamond (whole pixels at tile corners)
const OY = 24; // headroom for tall buildings
export const ISO = { w: (map.w + map.h) * KX, h: (map.w + map.h) * KY + OY, ox: map.h * KX, oy: OY, tw: 20, th: 10 };
export function isoPt(x: number, y: number) {
  return { x: ISO.ox + (x - y) * KX, y: ISO.oy + (x + y) * KY };
}
type B = { id: string; x: number; y: number; w: number; h: number };
/** Building sprite: base centred on the footprint centre. */
export function buildingDraw(b: B, r: [number, number, number, number]) {
  const c = isoPt(b.x + b.w / 2, b.y + b.h / 2);
  return { x: Math.round(c.x - r[2] / 2), y: Math.round(c.y + r[2] / 4 - r[3]) };
}
/** van_sw faces down-left on screen (logical +y); van_ne faces up-right (logical -y). Mirrors cover the rest. */
export function vanSprite(facing: 'left' | 'right' | 'up' | 'down') {
  if (facing === 'down') return { name: 'van_sw', flip: false };
  if (facing === 'right') return { name: 'van_sw', flip: true };
  if (facing === 'up') return { name: 'van_ne', flip: false };
  return { name: 'van_ne', flip: true };
}
export type DrawItem =
  | { kind: 'building'; depth: number; id: string; open: boolean; b: B }
  | { kind: 'van'; depth: number; v: ReturnType<typeof M.fleetAt>[number] };
export function drawList(s: G.GameState, t: number): DrawItem[] {
  const open = new Set(G.unlockedClients(s));
  const items: DrawItem[] = [];
  for (const b of [map.shop, ...map.buildings]) items.push({ kind: 'building', depth: b.x + b.w / 2 + b.y + b.h / 2, id: b.id, open: b.id === 'shop' || open.has(b.id), b });
  for (const v of M.fleetAt(s, t)) {
    const r = v.pose.rect;
    items.push({ kind: 'van', depth: r.x + r.w / 2 + r.y + r.h / 2, v });
  }
  return items.sort((a, b) => a.depth - b.depth);
}
