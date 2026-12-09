import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../src/logic/iso.ts';
import * as M from '../src/logic/map.ts';
import * as G from '../src/logic/game.ts';
import { ISO_RECTS } from '../src/render/isoart.ts';
import map from '../src/data/map.json' with { type: 'json' };
import clients from '../src/data/clients.json' with { type: 'json' };

test('iso: projection maps the logical map into the native canvas, tiles land on whole pixels', () => {
  const corners = [[0, 0], [map.w, 0], [0, map.h], [map.w, map.h]].map(([x, y]) => I.isoPt(x, y));
  for (const p of corners) {
    assert.ok(p.x >= 0 && p.x <= I.ISO.w, 'x in canvas ' + p.x);
    assert.ok(p.y >= 0 && p.y <= I.ISO.h, 'y in canvas ' + p.y);
  }
  assert.equal(I.isoPt(0, map.h).x, 0, 'left corner touches the edge');
  assert.equal(I.isoPt(map.w, 0).x, I.ISO.w, 'right corner touches the edge');
  for (let x = 0; x <= map.w; x += map.tile) for (let y = 0; y <= map.h; y += map.tile) {
    const p = I.isoPt(x, y);
    assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y), `tile corner ${x},${y} -> ${p.x},${p.y}`);
  }
  assert.ok(I.ISO.w <= 340, 'fits a 360px phone at 1x');
  assert.ok(I.ISO.h <= 260);
});

test('iso: every building and the shop has pixel art, drawn fully inside the canvas', () => {
  for (const b of [map.shop, ...map.buildings]) {
    const r = ISO_RECTS['b_' + b.id];
    assert.ok(r, 'missing sprite b_' + b.id);
    const d = I.buildingDraw(b, r);
    assert.ok(Number.isInteger(d.x) && Number.isInteger(d.y));
    assert.ok(d.x >= 0 && d.y >= 0 && d.x + r[2] <= I.ISO.w && d.y + r[3] <= I.ISO.h, `${b.id} off canvas ${JSON.stringify(d)}`);
  }
  for (const v of ['van_sw', 'van_ne']) assert.ok(ISO_RECTS[v], 'missing ' + v);
  assert.equal((clients as any[]).length, map.buildings.length);
});

test('iso: van sprite and mirror follow the driving direction', () => {
  assert.deepEqual(I.vanSprite('down'), { name: 'van_sw', flip: false });
  assert.deepEqual(I.vanSprite('right'), { name: 'van_sw', flip: true });
  assert.deepEqual(I.vanSprite('up'), { name: 'van_ne', flip: false });
  assert.deepEqual(I.vanSprite('left'), { name: 'van_ne', flip: true });
});

test('iso: painter order draws far things first (vans behind buildings when further back)', () => {
  const s = G.newGame(1e12, 1);
  for (const j of G.JOBS) { s.jobs[j.id].unlocked = true; s.jobs[j.id].techs = 5; s.jobs[j.id].out = 5; }
  for (const c of clients as any[]) s.clients[c.id] = true;
  const items = I.drawList(s, 12.3);
  assert.ok(items.length >= map.buildings.length + 1);
  for (let i = 1; i < items.length; i++) assert.ok(items[i].depth >= items[i - 1].depth, 'sorted by depth');
  assert.ok(items.some((it) => it.kind === 'van'));
  for (const it of items) assert.ok(Number.isFinite(it.depth));
});
