import type { GameData, GameState, Unit, World } from './types.ts';

function cloneWorld(world: World): World {
  return { width: world.width, height: world.height };
}

function cloneUnit(unit: Unit): Unit {
  return {
    id: unit.id,
    x: unit.x,
    y: unit.y,
    vx: unit.vx,
    vy: unit.vy,
    radius: unit.radius,
    color: unit.color,
    team: unit.team,
  };
}

/** Create a new game state from data files. Clones so data files stay untouched. */
export function createGame(data: GameData): GameState {
  return {
    world: cloneWorld(data.world),
    units: data.units.map(cloneUnit),
  };
}

function bounce(unit: Unit, world: World): void {
  const minX = unit.radius;
  const maxX = world.width - unit.radius;
  const minY = unit.radius;
  const maxY = world.height - unit.radius;

  if (unit.x < minX) {
    unit.x = minX;
    unit.vx = Math.abs(unit.vx);
  } else if (unit.x > maxX) {
    unit.x = maxX;
    unit.vx = -Math.abs(unit.vx);
  }

  if (unit.y < minY) {
    unit.y = minY;
    unit.vy = Math.abs(unit.vy);
  } else if (unit.y > maxY) {
    unit.y = maxY;
    unit.vy = -Math.abs(unit.vy);
  }
}

/** Advance the world by dt seconds. Mutates and returns the same state. */
export function tick(state: GameState, dt: number): GameState {
  if (dt === 0) return state;
  for (const unit of state.units) {
    unit.x += unit.vx * dt;
    unit.y += unit.vy * dt;
    bounce(unit, state.world);
  }
  return state;
}
