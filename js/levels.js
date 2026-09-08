import { GRID_SIZE, TERRAIN } from "./constants.js";

// Metatile data is expressed on the original 13×13 grid. Values follow the
// documented Battle City categories; rendering is original Canvas artwork.
const STAGE_1 = [
  [13,13,13,13,13,13,13,13,13,13,13,13,13],
  [13,4,13,4,13,4,13,4,13,4,13,4,13],
  [13,4,13,4,13,4,13,4,13,4,13,4,13],
  [13,4,13,4,13,4,9,4,13,4,13,4,13],
  [13,4,13,4,13,3,13,3,13,4,13,4,13],
  [13,3,13,3,13,1,13,1,13,3,13,3,13],
  [1,13,1,1,13,3,13,3,13,1,1,13,1],
  [8,13,3,3,13,1,13,1,13,3,3,13,8],
  [13,1,13,1,13,4,4,4,13,1,13,1,13],
  [13,4,13,4,13,4,13,4,13,4,13,4,13],
  [13,4,13,4,13,3,13,3,13,4,13,4,13],
  [13,4,13,4,13,13,13,13,13,4,13,4,13],
  [13,13,13,13,13,13,13,13,13,13,13,13,13],
];

const BRICK_MASKS = [0b1010, 0b1100, 0b0101, 0b0011, 0b1111];
const STEEL_MASKS = [0b1010, 0b1100, 0b0101, 0b0011, 0b1111];

export const LEVELS = [STAGE_1];

export function expandLevel(stageNumber = 1) {
  const source = LEVELS[(stageNumber - 1) % LEVELS.length];
  const grid = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => TERRAIN.EMPTY),
  );

  source.forEach((row, metaY) => {
    row.forEach((value, metaX) => {
      let terrain = TERRAIN.EMPTY;
      let mask = 0;
      if (value >= 0 && value <= 4) {
        terrain = TERRAIN.BRICK;
        mask = BRICK_MASKS[value];
      } else if (value >= 5 && value <= 9) {
        terrain = TERRAIN.STEEL;
        mask = STEEL_MASKS[value - 5];
      } else if (value === 10) {
        terrain = TERRAIN.WATER;
        mask = 0b1111;
      } else if (value === 11) {
        terrain = TERRAIN.FOREST;
        mask = 0b1111;
      } else if (value === 12) {
        terrain = TERRAIN.ICE;
        mask = 0b1111;
      }

      for (let quadrant = 0; quadrant < 4; quadrant += 1) {
        if (!(mask & (1 << quadrant))) continue;
        const x = metaX * 2 + (quadrant % 2);
        const y = metaY * 2 + Math.floor(quadrant / 2);
        grid[y][x] = terrain;
      }
    });
  });

  installBaseWall(grid, TERRAIN.BRICK);
  return grid;
}

export function installBaseWall(grid, material = TERRAIN.BRICK) {
  const cells = [
    [11, 23], [12, 23], [13, 23], [14, 23],
    [11, 24], [14, 24], [11, 25], [14, 25],
  ];
  for (const [x, y] of cells) grid[y][x] = material;
}

export function countTerrain(grid, terrain) {
  return grid.flat().filter((cell) => cell === terrain).length;
}
