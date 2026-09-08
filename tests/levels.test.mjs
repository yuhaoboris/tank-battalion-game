import test from "node:test";
import assert from "node:assert/strict";

import { GRID_SIZE, TERRAIN } from "../js/constants.js";
import { LEVELS, countTerrain, expandLevel } from "../js/levels.js";

test("stage data expands from 13×13 metatiles to a 26×26 collision grid", () => {
  const grid = expandLevel(1);
  assert.equal(grid.length, GRID_SIZE);
  assert.ok(grid.every((row) => row.length === GRID_SIZE));
  assert.ok(countTerrain(grid, TERRAIN.BRICK) > 100);
  assert.ok(countTerrain(grid, TERRAIN.STEEL) > 0);
});

test("the eagle wall is installed around the two-cell base", () => {
  const grid = expandLevel(1);
  const wallCells = [
    [11, 23], [12, 23], [13, 23], [14, 23],
    [11, 24], [14, 24], [11, 25], [14, 25],
  ];
  for (const [x, y] of wallCells) assert.equal(grid[y][x], TERRAIN.BRICK);
  assert.equal(grid[24][12], TERRAIN.EMPTY);
  assert.equal(grid[25][13], TERRAIN.EMPTY);
});

test("each level expansion returns an independent mutable grid", () => {
  const first = expandLevel(1);
  const second = expandLevel(1);
  first[0][0] = TERRAIN.WATER;
  assert.equal(second[0][0], TERRAIN.EMPTY);
});

test("all 35 original stage layouts decode to valid terrain", () => {
  assert.equal(LEVELS.length, 35);
  const totals = new Map();
  for (let stage = 1; stage <= 35; stage += 1) {
    const grid = expandLevel(stage);
    assert.equal(grid.length, 26);
    for (const terrain of Object.values(TERRAIN)) {
      totals.set(terrain, (totals.get(terrain) || 0) + countTerrain(grid, terrain));
    }
  }
  assert.ok(totals.get(TERRAIN.WATER) > 0);
  assert.ok(totals.get(TERRAIN.FOREST) > 0);
  assert.ok(totals.get(TERRAIN.ICE) > 0);
});
