export const ENEMY_TYPES = Object.freeze(["basic", "fast", "power", "armor"]);

export const ENEMY_SPECS = Object.freeze({
  basic: Object.freeze({ speed: 30, bulletSpeed: 105, hp: 1, score: 100 }),
  fast: Object.freeze({ speed: 56, bulletSpeed: 118, hp: 1, score: 200 }),
  power: Object.freeze({ speed: 38, bulletSpeed: 185, hp: 1, score: 300 }),
  armor: Object.freeze({ speed: 34, bulletSpeed: 122, hp: 4, score: 400 }),
});

// Type slots and counts decoded from the original 35-stage enemy tables.
// 0 basic, 1 fast, 2 power, 3 armor. Each generated wave contains 20 tanks.
const TYPE_SLOTS = [
  [0,1,2,3], [3,1,2,0], [0,1,2,3], [2,1,0,3], [2,3,0,1],
  [2,1,0,3], [0,1,2,0], [2,3,1,0], [0,1,2,3], [0,1,2,3],
  [1,3,2,1], [2,1,0,3], [2,1,0,3], [2,1,0,3], [0,2,1,3],
  [0,2,1,3], [3,1,2,0], [3,0,2,1], [1,3,0,2], [1,0,2,3],
  [2,1,0,3], [1,0,2,3], [3,0,2,1], [2,3,1,0], [2,1,0,3],
  [1,3,0,2], [2,3,1,0], [1,3,0,2], [2,1,0,3], [0,1,2,3],
  [2,1,3,2], [3,0,2,1], [1,3,2,1], [2,1,0,3], [2,1,0,3],
];

const TYPE_COUNTS = [
  [18,2,0,0], [2,4,0,14], [14,4,0,2], [10,5,2,3], [5,2,8,5],
  [7,2,9,2], [3,4,6,7], [7,2,4,7], [6,4,7,3], [12,2,4,2],
  [5,6,4,5], [8,6,0,6], [8,8,0,4], [10,4,0,6], [2,0,10,8],
  [16,0,2,2], [2,2,8,8], [4,2,6,8], [4,8,4,4], [8,2,2,8],
  [8,2,6,4], [8,6,2,4], [6,0,4,10], [4,2,4,10], [2,8,0,10],
  [6,6,4,4], [2,8,8,2], [2,1,15,2], [10,4,0,6], [4,8,4,4],
  [3,8,6,3], [8,6,2,4], [4,8,4,4], [4,10,0,6], [4,6,0,10],
];

export function enemySequenceForStage(stageNumber) {
  const index = ((stageNumber - 1) % TYPE_SLOTS.length + TYPE_SLOTS.length) % TYPE_SLOTS.length;
  const sequence = [];
  for (let slot = 0; slot < 4; slot += 1) {
    for (let count = 0; count < TYPE_COUNTS[index][slot]; count += 1) {
      sequence.push(ENEMY_TYPES[TYPE_SLOTS[index][slot]]);
    }
  }
  return sequence;
}

export const POWER_UP_CARRIER_INDICES = Object.freeze([3, 10, 17]);
export const POWER_UP_TYPES = Object.freeze(["grenade", "helmet", "shovel", "star", "tank", "clock"]);
