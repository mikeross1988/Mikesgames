/** Shared types for game objects. Keep data files in the same shape. */

export type Team = string;

export type World = {
  width: number;
  height: number;
};

export type Unit = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  team: Team;
};

export type GameData = {
  world: World;
  units: Unit[];
};

export type GameState = {
  world: World;
  units: Unit[];
};
