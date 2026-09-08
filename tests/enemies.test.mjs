import test from "node:test";
import assert from "node:assert/strict";

import {
  ENEMY_SPECS,
  POWER_UP_CARRIER_INDICES,
  POWER_UP_TYPES,
  enemySequenceForStage,
} from "../js/enemies.js";

test("every original stage has a 20-tank enemy wave", () => {
  for (let stage = 1; stage <= 35; stage += 1) {
    const sequence = enemySequenceForStage(stage);
    assert.equal(sequence.length, 20, `stage ${stage}`);
    assert.ok(sequence.every((type) => ENEMY_SPECS[type]));
  }
});

test("stage one begins with 18 basic tanks and ends with two fast tanks", () => {
  const sequence = enemySequenceForStage(1);
  assert.deepEqual(sequence.slice(0, 18), Array(18).fill("basic"));
  assert.deepEqual(sequence.slice(18), ["fast", "fast"]);
});

test("power-up carriers and six pickup categories match the classic cadence", () => {
  assert.deepEqual([...POWER_UP_CARRIER_INDICES], [3, 10, 17]);
  assert.deepEqual([...POWER_UP_TYPES], ["grenade", "helmet", "shovel", "star", "tank", "clock"]);
});
