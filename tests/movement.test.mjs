import test from "node:test";
import assert from "node:assert/strict";
import { BattleCityGame } from "../js/game.js";
import { DIR, TERRAIN } from "../js/constants.js";
import { expandLevel } from "../js/levels.js";

function forestCorner() {
  const game = Object.create(BattleCityGame.prototype);
  game.grid = expandLevel(2);
  game.grid[9].fill(TERRAIN.EMPTY, 8, 12);
  game.player = { alive: true, x: 74.5, y: 80, dir: DIR.LEFT };
  game.enemies = [{ alive: true, x: 60, y: 71, dir: DIR.RIGHT }];
  return game;
}

test("turning beside the forest keeps both tanks free to move away", () => {
  const game = forestCorner();
  const enemy = game.enemies[0];
  assert.ok(game.moveTank(game.player, DIR.DOWN, 0.9));
  assert.equal(game.player.x, 74.5);
  assert.ok(game.moveTank(enemy, DIR.LEFT, 0.5));
});

test("idle alignment cannot push the player into another tank", () => {
  const game = forestCorner();
  Object.assign(game.player, { x: 72.4, dir: DIR.DOWN });
  game.enemies[0].x = 58.3;
  game.snapTank(game.player);
  assert.equal(game.player.x, 72.4);
});

test("overlapping tanks can separate but cannot drive through each other", () => {
  const game = forestCorner();
  game.player.x = 72;
  const enemy = game.enemies[0];
  assert.equal(game.moveTank(game.player, DIR.LEFT, 0.5), false);
  assert.equal(game.moveTank(enemy, DIR.RIGHT, 0.5), false);
  for (let i = 0; i < 2; i++) {
    assert.ok(game.moveTank(game.player, DIR.RIGHT, 0.5));
    assert.ok(game.moveTank(enemy, DIR.LEFT, 0.5));
  }
  assert.equal(game.moveTank(game.player, DIR.LEFT, 0.5), false);
});

test("turns still align to a free lane and walls still block movement", () => {
  const game = forestCorner();
  game.enemies = [];
  assert.ok(game.moveTank(game.player, DIR.DOWN, 1));
  assert.equal(game.player.x, 72);
  game.moveTank(game.player, DIR.RIGHT, 20);
  assert.ok(game.player.x <= 81);
});

test("a tank can leave a fully occupied spawn without reversing through its neighbor", () => {
  const game = forestCorner();
  Object.assign(game.enemies[0], { x: game.player.x, y: game.player.y });
  assert.ok(game.moveTank(game.player, DIR.LEFT, 0.5));
  assert.equal(game.moveTank(game.player, DIR.RIGHT, 1), false);
});
