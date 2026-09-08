export const VIEW_WIDTH = 256;
export const VIEW_HEIGHT = 240;
export const FIELD_X = 8;
export const FIELD_Y = 16;
export const FIELD_SIZE = 208;
export const CELL = 8;
export const GRID_SIZE = 26;
export const TANK_SIZE = 16;

export const DIR = Object.freeze({ UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 });
export const VECTORS = Object.freeze([
  Object.freeze({ x: 0, y: -1 }),
  Object.freeze({ x: 1, y: 0 }),
  Object.freeze({ x: 0, y: 1 }),
  Object.freeze({ x: -1, y: 0 }),
]);

export const TERRAIN = Object.freeze({
  EMPTY: 0,
  BRICK: 1,
  STEEL: 2,
  WATER: 3,
  FOREST: 4,
  ICE: 5,
});

export const COLORS = Object.freeze({
  black: "#000000",
  border: "#747474",
  borderDark: "#555555",
  cream: "#f8f0d0",
  yellow: "#f8b800",
  yellowLight: "#f8d878",
  orange: "#d84c00",
  orangeLight: "#f87820",
  white: "#fcfcfc",
  gray: "#a4a4a4",
  grayDark: "#585858",
  green: "#087800",
  greenLight: "#58a800",
  blue: "#0058f8",
  blueLight: "#3cbcfc",
  red: "#d82800",
});
