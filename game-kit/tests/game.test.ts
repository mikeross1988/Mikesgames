/**
 * Demo game logic tests. Written first (red), then src/logic/game.ts
 * was filled in until these passed (green). Do not weaken these tests
 * to make a run go green.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame, tick } from '../src/logic/game.ts';
import type { GameData, Unit } from '../src/logic/types.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadData(): GameData {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/data/world.json'), 'utf8'));
  const { units } = JSON.parse(readFileSync(join(ROOT, 'src/data/units.json'), 'utf8'));
  return { world, units };
}

function sample(): GameData {
  return {
    world: { width: 200, height: 100 },
    units: [
      { id: 'u', x: 50, y: 40, vx: 10, vy: -5, radius: 8, color: '#fff', team: 'blue' },
    ],
  };
}

describe('createGame', () => {
  it('copies world size and every unit from the data file', () => {
    const data = loadData();
    const state = createGame(data);
    assert.equal(state.world.width, data.world.width);
    assert.equal(state.world.height, data.world.height);
    assert.equal(state.units.length, data.units.length);
    for (let i = 0; i < data.units.length; i++) {
      const u = state.units[i];
      const src = data.units[i];
      assert.equal(u.id, src.id);
      assert.equal(u.x, src.x);
      assert.equal(u.y, src.y);
      assert.equal(u.vx, src.vx);
      assert.equal(u.vy, src.vy);
      assert.equal(u.radius, src.radius);
      assert.equal(u.color, src.color);
      assert.equal(u.team, src.team);
    }
  });

  it('clones units so later ticks cannot mutate the data file objects', () => {
    const data = sample();
    const original = data.units[0];
    const state = createGame(data);
    state.units[0].x = 999;
    state.units[0].vx = 0;
    assert.equal(original.x, 50);
    assert.equal(original.vx, 10);
    assert.notEqual(state.units[0], original);
  });

  it('starts with the four demo units from units.json', () => {
    const state = createGame(loadData());
    assert.deepEqual(
      state.units.map((u) => u.id).sort(),
      ['raider-a', 'raider-b', 'scout-a', 'scout-b'],
    );
  });
});

describe('tick', () => {
  it('moves each unit by velocity * dt', () => {
    const state = createGame(sample());
    tick(state, 0.5);
    const u = state.units[0];
    assert.equal(u.x, 50 + 10 * 0.5);
    assert.equal(u.y, 40 + -5 * 0.5);
  });

  it('does not move when dt is 0', () => {
    const state = createGame(sample());
    tick(state, 0);
    assert.equal(state.units[0].x, 50);
    assert.equal(state.units[0].y, 40);
  });

  it('bounces off the right wall and stays fully inside the world', () => {
    const data: GameData = {
      world: { width: 100, height: 100 },
      units: [{ id: 'u', x: 90, y: 50, vx: 40, vy: 0, radius: 10, color: '#fff', team: 'blue' }],
    };
    const state = createGame(data);
    tick(state, 1);
    const u = state.units[0];
    assert.equal(u.x, 90); // 100 - radius
    assert.ok(u.vx < 0, `expected vx inverted, got ${u.vx}`);
    assert.ok(u.x + u.radius <= state.world.width);
  });

  it('bounces off the left wall and stays fully inside the world', () => {
    const data: GameData = {
      world: { width: 100, height: 100 },
      units: [{ id: 'u', x: 10, y: 50, vx: -40, vy: 0, radius: 10, color: '#fff', team: 'blue' }],
    };
    const state = createGame(data);
    tick(state, 1);
    const u = state.units[0];
    assert.equal(u.x, 10);
    assert.ok(u.vx > 0, `expected vx inverted, got ${u.vx}`);
    assert.ok(u.x - u.radius >= 0);
  });

  it('bounces off the top and bottom walls', () => {
    const top = createGame({
      world: { width: 100, height: 80 },
      units: [{ id: 't', x: 40, y: 8, vx: 0, vy: -20, radius: 8, color: '#fff', team: 'blue' }],
    });
    tick(top, 1);
    assert.equal(top.units[0].y, 8);
    assert.ok(top.units[0].vy > 0);

    const bottom = createGame({
      world: { width: 100, height: 80 },
      units: [{ id: 'b', x: 40, y: 72, vx: 0, vy: 20, radius: 8, color: '#fff', team: 'blue' }],
    });
    tick(bottom, 1);
    assert.equal(bottom.units[0].y, 72);
    assert.ok(bottom.units[0].vy < 0);
  });

  it('keeps every demo unit inside the world after many ticks', () => {
    const state = createGame(loadData());
    for (let i = 0; i < 240; i++) tick(state, 1 / 60);
    for (const u of state.units) {
      assert.ok(u.x - u.radius >= 0, `${u.id} left ${u.x}`);
      assert.ok(u.y - u.radius >= 0, `${u.id} top ${u.y}`);
      assert.ok(u.x + u.radius <= state.world.width, `${u.id} right ${u.x}`);
      assert.ok(u.y + u.radius <= state.world.height, `${u.id} bottom ${u.y}`);
    }
  });
});

describe('logic / render split', () => {
  it('does not import render modules from src/logic/', () => {
    const dir = join(ROOT, 'src/logic');
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.ts')) continue;
      const text = readFileSync(join(dir, name), 'utf8');
      assert.equal(
        /from\s+['"][^'"]*render[^'"]*['"]/.test(text),
        false,
        `${name} imports a render module`,
      );
    }
  });
});
