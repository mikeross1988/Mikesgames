import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/logic/map.ts';
import * as G from '../src/logic/game.ts';
import map from '../src/data/map.json' with { type: 'json' };
import clients from '../src/data/clients.json' with { type: 'json' };

// v0.3: a 2D city grid replaces the v0.2 single street. These tests replace the street/lane tests.
type R = { x: number; y: number; w: number; h: number };
const hit = (a: R, b: R) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: R, o: R) => a.x >= o.x && a.y >= o.y && a.x + a.w <= o.x + o.w && a.y + a.h <= o.y + o.h;
const canvas: R = { x: 0, y: 0, w: map.w, h: map.h };
const T = map.tile;
const rectOnRoads = (r: R) => [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y + r.h / 2]]
  .every(([x, y]) => M.onRoad({ x, y }));

test('city: tile grid, several roads with at least 2 intersections, all roads inside the map', () => {
  assert.equal(map.w % T, 0); assert.equal(map.h % T, 0);
  assert.ok(map.roads.length >= 3);
  assert.ok(map.roads.some((r) => r.dir === 'h') && map.roads.some((r) => r.dir === 'v'));
  assert.ok(M.intersections().length >= 2);
  for (const r of map.roads) { assert.ok(inside(r, canvas), r.id); for (const k of ['x', 'y', 'w', 'h'] as const) assert.equal(r[k] % T, 0, `${r.id}.${k} on the tile grid`); }
});
test('city: roads all connect into one network', () => {
  const tiles = new Set<string>();
  for (const r of map.roads) for (let x = r.x; x < r.x + r.w; x += T) for (let y = r.y; y < r.y + r.h; y += T) tiles.add(`${x},${y}`);
  const start = [...tiles][0]; const seen = new Set([start]); const q = [start];
  while (q.length) {
    const [x, y] = q.pop()!.split(',').map(Number);
    for (const [dx, dy] of [[T, 0], [-T, 0], [0, T], [0, -T]]) { const k = `${x + dx},${y + dy}`; if (tiles.has(k) && !seen.has(k)) { seen.add(k); q.push(k); } }
  }
  assert.equal(seen.size, tiles.size, 'some road tiles are cut off');
});
test('city: shop + one building per client on blocks: inside the map, on the grid, not on roads, no overlaps', () => {
  assert.deepEqual(map.buildings.map((b) => b.id), (clients as any[]).map((c) => c.id));
  const rects: [string, R][] = [['shop', map.shop], ...map.buildings.map((b) => [b.id, b] as [string, R])];
  for (const [n, r] of rects) {
    assert.ok(inside(r, canvas), n + ' inside the map');
    for (const k of ['x', 'y', 'w', 'h'] as const) assert.equal(r[k] % T, 0, `${n}.${k} on the tile grid`);
    for (const road of map.roads) assert.ok(!hit(r, road), `${n} sits on road ${road.id}`);
    assert.ok(r.w >= 3 * T && r.h >= 2 * T, n + ' big enough to read');
  }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!hit(rects[i][1], rects[j][1]), `${rects[i][0]} overlaps ${rects[j][0]}`);
});
test('routes: every client is reachable from the shop along road centre lines (axis-aligned, on roads)', () => {
  const slots = M.parkingSlots();
  assert.equal(slots.length, map.buildings.length * map.slotsPerBuilding);
  for (const s of slots) {
    assert.ok(s.path.length >= 2, s.building + ' has a route');
    const a = s.path[0], b = s.path[s.path.length - 1];
    assert.ok(M.onRoad(a), s.building + ' start off road');
    assert.deepEqual(b, s.curb);
    for (let i = 1; i < s.path.length; i++) {
      const p = s.path[i - 1], q = s.path[i];
      assert.ok(p.x === q.x || p.y === q.y, 'segments are straight');
      for (let k = 0; k <= 10; k++) assert.ok(M.onRoad({ x: p.x + (q.x - p.x) * k / 10, y: p.y + (q.y - p.y) * k / 10 }), `${s.building} route leaves the road`);
    }
    assert.ok(rectOnRoads(s.rect), `${s.building}#${s.slot} parks on the road`);
    for (const bl of [map.shop, ...map.buildings]) assert.ok(!hit(s.rect, bl), `${s.building}#${s.slot} parked van overlaps a building`);
  }
});
test('vans stay on roads for the whole trip, poses are deterministic, phases in order', () => {
  for (const slot of M.parkingSlots()) {
    const seen = new Set<string>();
    for (let t = 0; t < 10; t += 0.05) {
      const p = M.vanPose(slot, t, 10, 0);
      seen.add(p.phase);
      assert.ok(inside(p.rect, canvas), `pose in map at t=${t}`);
      assert.ok(rectOnRoads(p.rect), `${slot.building} van off road at t=${t.toFixed(2)} (${JSON.stringify(p.rect)})`);
      assert.deepEqual(M.vanPose(slot, t, 10, 0), p);
      assert.ok(p.progress >= 0 && p.progress <= 1);
      assert.equal(p.rect.x, Math.round(p.rect.x)); assert.equal(p.rect.y, Math.round(p.rect.y));
    }
    assert.deepEqual([...seen].sort(), ['back', 'out', 'work']);
  }
});
test('van pose: wraps to a cash pop exactly once per cycle', () => {
  const slot = M.parkingSlots()[0];
  let pops = 0, prev = M.vanPose(slot, 0, 6, 0).cycle;
  for (let i = 1; i <= 600; i++) { const c = M.vanPose(slot, i / 10, 6, 0).cycle; if (c !== prev) pops++; prev = c; }
  assert.equal(pops, 10);
});
test('fleet: visible vans follow dispatched techs, capped, only to open clients', () => {
  const s = G.newGame(1e12, 1);
  assert.equal(M.fleet(s).length, 0);
  s.jobs.ext.techs = 50; s.jobs.ext.out = 50;
  const f1 = M.fleet(s);
  assert.equal(f1.length, 1, 'one van per trade per client; extra techs are implied');
  assert.equal(f1[0].slot.building, 'corner');
  for (const c of clients as any[]) s.clients[c.id] = true;
  // v0.5: a trade sends a van to each client that buys its work (capped), never two to the same client
  const fe = M.fleet(s);
  assert.ok(fe.length > 1 && fe.every((v) => v.job === 'ext'));
  assert.equal(new Set(fe.map((v) => v.slot.building)).size, fe.length);
  s.jobs.fa.techs = 10; s.jobs.fa.out = 10;
  const f2 = M.fleet(s);
  assert.ok(f2.some((v) => v.job === 'fa') && f2.some((v) => v.job === 'ext'), 'trades share the vans');
  assert.ok(f2.length <= map.maxVans);
  assert.equal(new Set(f2.map((v) => v.slot.building + '#' + v.slot.slot)).size, f2.length);
  s.jobs.fa.out = 0;
  s.jobs.ext.out = 1;
  assert.equal(M.fleet(s).length, 1);
  assert.equal(M.fleet(s)[0].job, 'ext');
});

// v0.3.1: vans must read cleanly (Mike's phone, 412x915, scale 1:1 with the 320x224 map).
const overlapArea = (a: R, b: R) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
function lateFleet() {
  const s = G.newGame(1e12, 1);
  for (const j of G.JOBS) { s.jobs[j.id].unlocked = true; s.jobs[j.id].techs = 50; s.jobs[j.id].out = 50; }
  for (const c of clients as any[]) s.clients[c.id] = true;
  return s;
}
test('v0.3.1: sampled frames have no van-on-van overlap (driving or parked; tiny tolerance)', () => {
  const s = lateFleet();
  const TOL = 4; // px^2 allowed (a sliver of a pixel, not a stacked body)
  const hits: string[] = [];
  for (let t = 0; t <= 40; t += 0.05) {
    const items = M.fleetAt(s, t);
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].pose.rect, b = items[j].pose.rect;
      const area = overlapArea(a, b);
      if (area > TOL) hits.push(`t=${t.toFixed(2)} ${items[i].job}@${items[i].pose.phase} vs ${items[j].job}@${items[j].pose.phase} area=${area} ${JSON.stringify(a)} ${JSON.stringify(b)}`);
    }
    if (hits.length > 8) break;
  }
  assert.equal(hits.length, 0, hits.slice(0, 6).join('\n'));
});
test('v0.3.1/v0.5: at most one visible van per trade per client, and at most maxVans, extras implied', () => {
  const s = lateFleet();
  const f = M.fleet(s);
  assert.ok(f.length <= map.maxVans);
  assert.equal(new Set(f.map((v) => v.job + '@' + v.slot.building)).size, f.length, 'two vans of one trade at one client');
  assert.equal(new Set(f.map((v) => v.slot.building + '#' + v.slot.slot)).size, f.length);
});

// v0.5 (Mike, Dec 9): "vans driving on the sidewalk". vanPose was tested, but the fleet (fleetAt) moved waiting vans
// onto the sidewalk beside the shop and the queue logic could push them there. Check what is actually drawn.
function laneStates(): G.GameState[] {
  const early = G.newGame(1e12, 2); early.jobs.ext.techs = early.jobs.ext.out = 3; early.jobs.fa.techs = early.jobs.fa.out = 2;
  const late = lateFleet();
  const mike = lateFleet(); mike.mike = { pulledJob: 'fa', duration: 40, left: 25, rant: null, rantAt: 0 } as any;
  return [early, late, mike];
}
test('v0.5: every drawn van (fleetAt) stays inside the road lanes while driving or waiting, never on the sidewalk', () => {
  const bad: string[] = [];
  laneStates().forEach((s, k) => {
    for (let t = 0; t < 120; t += 0.25) {
      for (const v of M.fleetAt(s, t)) if (!rectOnRoads(v.pose.rect)) bad.push(`state${k} t=${t} ${v.job}@${v.slot.building} ${v.pose.phase} ${JSON.stringify(v.pose.rect)}`);
    }
  });
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} off-road van frames`);
});
