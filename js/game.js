import {
  CELL,
  COLORS,
  DIR,
  FIELD_SIZE,
  FIELD_X,
  FIELD_Y,
  GRID_SIZE,
  TANK_SIZE,
  TERRAIN,
  VECTORS,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "./constants.js";
import {
  ENEMY_SPECS,
  ENEMY_TYPES,
  POWER_UP_CARRIER_INDICES,
  POWER_UP_TYPES,
  enemySequenceForStage,
} from "./enemies.js";
import { countTerrain, expandLevel, installBaseWall } from "./levels.js";
import { RetroAudio } from "./audio.js";
import { drawPixelText } from "./pixel-font.js";

const canvas = document.querySelector("#game");
const statusNode = document.querySelector("#game-status");

const DIFFICULTIES = {
  easy:   { speed: 1,    fireInterval: 1,   spawnInterval: 1.45 },
  medium: { speed: 1.15, fireInterval: 0.8, spawnInterval: 1.2 },
  hard:   { speed: 1.3,  fireInterval: 0.6, spawnInterval: 0.95 },
};

const KEY_CONTROLS = new Map([
  ["ArrowUp", "up"], ["KeyW", "up"],
  ["ArrowRight", "right"], ["KeyD", "right"],
  ["ArrowDown", "down"], ["KeyS", "down"],
  ["ArrowLeft", "left"], ["KeyA", "left"],
  ["Space", "fire"], ["KeyJ", "fire"], ["KeyK", "fire"],
]);

const CONTROL_DIR = new Map([
  ["up", DIR.UP], ["right", DIR.RIGHT],
  ["down", DIR.DOWN], ["left", DIR.LEFT],
]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

class BattleCityGame {
  constructor(target) {
    this.canvas = target;
    this.ctx = target.getContext("2d", { alpha: false });
    this.ctx.imageSmoothingEnabled = false;
    this.state = "title";
    this.difficulty = "easy";
    this.difficultyMenu = document.querySelector(".difficulty");
    this.difficultyButtons = [...this.difficultyMenu.querySelectorAll("button")];
    this.stateBeforePause = "playing";
    this.stateTimer = 0;
    this.gameOverTimer = 0;
    this.resultElapsed = 0;
    this.lastTallyCount = -1;
    this.stage = 1;
    this.score = 0;
    this.highScore = this.loadHighScore();
    this.lives = 3;
    this.baseAlive = true;
    this.grid = expandLevel(1);
    this.player = this.createPlayer();
    this.enemies = [];
    this.bullets = [];
    this.effects = [];
    this.remainingToSpawn = 20;
    this.enemyQueue = enemySequenceForStage(1);
    this.kills = [0, 0, 0, 0];
    this.enemySequence = 0;
    this.spawnCursor = 0;
    this.spawnCooldown = 0;
    this.powerUp = null;
    this.freezeTimer = 0;
    this.shovelTimer = 0;
    this.bonusLifeAwarded = false;
    this.random = seededRandom(1985);
    this.controls = new Set();
    this.controlOrder = [];
    this.lastTime = 0;
    this.frame = 0;
    this.soundEnabled = true;
    this.audio = new RetroAudio();
    this.announcedState = "";

    this.bindInput();
    this.updateDomState(true);
    requestAnimationFrame((time) => this.loop(time));
  }

  createPlayer(power = 0) {
    return {
      id: "player",
      team: "player",
      type: "player",
      x: 8 * CELL,
      y: 24 * CELL,
      dir: DIR.UP,
      speed: 58,
      alive: true,
      spawnTimer: 0,
      respawnTimer: 0,
      shieldTimer: 3,
      fireCooldown: 0,
      fireBufferedUntil: 0,
      power,
      sliding: false,
      slideTimer: 0,
    };
  }

  loadHighScore() {
    try {
      const stored = Number.parseInt(localStorage.getItem("battle-city-high-score") || "20000", 10);
      return Number.isFinite(stored) ? Math.max(20000, stored) : 20000;
    } catch {
      return 20000;
    }
  }

  storeHighScore() {
    try {
      localStorage.setItem("battle-city-high-score", String(this.highScore));
    } catch {
      // Private browsing or storage policies can disable persistence; gameplay continues.
    }
  }

  bindInput() {
    for (const button of this.difficultyButtons) {
      button.addEventListener("click", () => this.selectDifficulty(button));
    }
    window.addEventListener("keydown", (event) => {
      if (event.repeat && !this.difficultyMenu.hidden && KEY_CONTROLS.has(event.code)) {
        event.preventDefault();
        return;
      }
      if (event.code === "Space" && this.difficultyButtons.includes(event.target)) return;
      void this.audio.unlock();
      const control = KEY_CONTROLS.get(event.code);
      if (control) {
        event.preventDefault();
        this.setControl(control, true);
      }

      if (event.code === "Enter") {
        event.preventDefault();
        this.primaryAction();
      } else if (event.code === "KeyP" || event.code === "Escape") {
        event.preventDefault();
        this.togglePause();
      } else if (event.code === "KeyR") {
        event.preventDefault();
        this.startGame();
      }
    });

    window.addEventListener("keyup", (event) => {
      if (event.code === "Space" && this.difficultyButtons.includes(event.target)) return;
      const control = KEY_CONTROLS.get(event.code);
      if (control) {
        event.preventDefault();
        this.setControl(control, false);
      }
    });

    window.addEventListener("blur", () => this.clearControls());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.state === "playing") this.togglePause();
    });

    // Touch browsers may grant audio playback only on release.
    window.addEventListener("pointerup", () => {
      if (this.audio.context && this.audio.context.state !== "running") void this.audio.unlock();
    });
    this.canvas.addEventListener("pointerdown", () => {
      void this.audio.unlock();
      this.canvas.focus({ preventScroll: true });
      if (this.state === "title") this.startGame();
    });

    for (const button of document.querySelectorAll("[data-control]")) {
      const control = button.dataset.control;
      const release = (event) => {
        event.preventDefault();
        this.setControl(control, false);
        button.classList.remove("is-active");
      };
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        void this.audio.unlock();
        button.setPointerCapture?.(event.pointerId);
        this.setControl(control, true);
        button.classList.add("is-active");
      });
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", release);
      button.addEventListener("contextmenu", (event) => event.preventDefault());
    }

    document.querySelector("[data-action='start']")?.addEventListener("click", () => this.primaryAction());
    document.querySelector("#pause-button")?.addEventListener("click", () => this.togglePause());
    document.querySelector("#restart-button")?.addEventListener("click", () => this.startGame());
    document.querySelector("#sound-button")?.addEventListener("click", (event) => {
      this.soundEnabled = !this.soundEnabled;
      void this.audio.unlock();
      this.audio.setEnabled(this.soundEnabled);
      if (this.soundEnabled) this.audio.play("pause");
      event.currentTarget.textContent = `声音 ${this.soundEnabled ? "ON" : "OFF"}`;
      event.currentTarget.setAttribute("aria-pressed", String(this.soundEnabled));
    });
  }

  selectDifficulty(button) {
    if (this.difficultyMenu.hidden) return;
    this.difficulty = button.dataset.difficulty;
    for (const option of this.difficultyButtons) {
      option.setAttribute("aria-pressed", String(option === button));
    }
    if (this.difficultyMenu.contains(document.activeElement)) button.focus({ preventScroll: true });
    void this.audio.unlock();
    this.audio.play("tally");
    this.updateDomState(true);
  }

  setControl(control, active) {
    if (active && !this.difficultyMenu.hidden && CONTROL_DIR.has(control)) {
      const buttons = this.difficultyButtons;
      const index = buttons.findIndex(button => button.dataset.difficulty === this.difficulty);
      const step = control === "left" || control === "up" ? -1 : 1;
      this.selectDifficulty(buttons[(index + step + buttons.length) % buttons.length]);
      return;
    }
    if (active) {
      if (control === "fire" && !this.controls.has(control) && this.state === "playing") {
        this.player.fireBufferedUntil = performance.now() + 60;
      }
      this.controls.add(control);
      if (control !== "fire") {
        this.controlOrder = this.controlOrder.filter((item) => item !== control);
        this.controlOrder.push(control);
      }
    } else {
      this.controls.delete(control);
      this.controlOrder = this.controlOrder.filter((item) => item !== control);
    }
  }

  clearControls() {
    this.player.fireBufferedUntil = 0;
    this.controls.clear();
    this.controlOrder.length = 0;
    document.querySelectorAll(".is-active").forEach((node) => node.classList.remove("is-active"));
  }

  primaryAction() {
    void this.audio.unlock();
    if (this.state === "title" || this.state === "gameOver") {
      this.startGame();
    } else {
      this.togglePause();
    }
  }

  togglePause() {
    if (this.state === "paused") {
      void this.audio.unlock();
      this.state = this.stateBeforePause;
      this.lastTime = performance.now();
      this.audio.play("pause");
    } else if (["playing", "stageIntro"].includes(this.state)) {
      this.stateBeforePause = this.state;
      this.state = "paused";
      this.clearControls();
      this.audio.stopEngine();
      this.audio.play("pause");
    }
    this.updateDomState(true);
  }

  startGame() {
    void this.audio.unlock();
    this.score = 0;
    this.lives = 3;
    this.stage = 1;
    this.bonusLifeAwarded = false;
    this.player = this.createPlayer(0);
    this.beginStage();
  }

  beginStage() {
    const retainedPower = this.player?.power || 0;
    this.grid = expandLevel(this.stage);
    this.player = this.createPlayer(retainedPower);
    this.enemies = [];
    this.bullets = [];
    this.effects = [];
    this.remainingToSpawn = 20;
    this.enemyQueue = enemySequenceForStage(this.stage);
    this.kills = [0, 0, 0, 0];
    this.enemySequence = 0;
    this.spawnCursor = 0;
    this.spawnCooldown = 0.15;
    this.powerUp = null;
    this.freezeTimer = 0;
    this.shovelTimer = 0;
    this.baseAlive = true;
    this.random = seededRandom(1985 + this.stage * 97);
    this.state = "stageIntro";
    this.stateTimer = 1.35;
    this.gameOverTimer = 0;
    this.resultElapsed = 0;
    this.lastTallyCount = -1;
    this.clearControls();
    this.audio.stopEngine();
    this.audio.play("stage");
    this.updateDomState(true);
  }

  loop(time) {
    if (!this.lastTime) this.lastTime = time;
    const delta = Math.min(0.034, Math.max(0, (time - this.lastTime) / 1000));
    this.lastTime = time;
    this.update(delta);
    this.draw();
    requestAnimationFrame((next) => this.loop(next));
  }

  update(delta) {
    this.frame += 1;
    if (this.state === "paused" || this.state === "title" || this.state === "gameOver") {
      if (this.state === "gameOver") this.gameOverTimer += delta;
      this.audio.stopEngine();
      this.updateEffects(delta);
      return;
    }

    if (this.state === "stageIntro") {
      this.stateTimer -= delta;
      if (this.stateTimer <= 0) {
        this.state = "playing";
        this.spawnEnemy();
        this.updateDomState(true);
      }
      return;
    }

    if (this.state === "stageResult") {
      this.stateTimer -= delta;
      this.resultElapsed += delta;
      const totalKills = this.kills.reduce((sum, value) => sum + value, 0);
      const tallyCount = Math.min(totalKills, Math.floor(Math.max(0, this.resultElapsed - 0.45) / 0.11));
      if (tallyCount > this.lastTallyCount && tallyCount > 0) this.audio.play("tally");
      this.lastTallyCount = tallyCount;
      this.updateEffects(delta);
      if (this.stateTimer <= 0) {
        this.stage += 1;
        this.beginStage();
      }
      return;
    }

    this.updatePlayer(delta);
    this.updatePowerUp(delta);
    this.updateEnemySpawns(delta);
    this.updateEnemies(delta);
    this.updateBullets(delta);
    this.updateEffects(delta);

    this.enemies = this.enemies.filter((enemy) => !enemy.dead);
    this.bullets = this.bullets.filter((bullet) => !bullet.dead);

    if (this.state === "playing" && this.remainingToSpawn === 0 && this.enemies.length === 0) {
      this.state = "stageResult";
      this.stateTimer = 5.2;
      this.resultElapsed = 0;
      this.lastTallyCount = -1;
      this.clearControls();
      this.audio.stopEngine();
      this.audio.play("clear");
      this.updateDomState(true);
    } else {
      this.updateDomState(false);
    }
  }

  updatePlayer(delta) {
    const player = this.player;
    player.fireCooldown = Math.max(0, player.fireCooldown - delta);
    player.shieldTimer = Math.max(0, player.shieldTimer - delta);

    if (!player.alive) {
      this.audio.stopEngine();
      player.respawnTimer -= delta;
      if (player.respawnTimer <= 0 && this.lives > 0 && this.baseAlive) {
        Object.assign(player, this.createPlayer(0));
      }
      return;
    }

    const movement = this.controlOrder.at(-1);
    if (movement && CONTROL_DIR.has(movement)) {
      const moved = this.moveTank(player, CONTROL_DIR.get(movement), player.speed * delta);
      this.audio.setEngine(moved);
      player.sliding = this.isTankOnIce(player);
      player.slideTimer = player.sliding ? 0.36 : 0;
    } else if (player.slideTimer > 0) {
      player.slideTimer -= delta;
      const moved = this.moveTank(player, player.dir, player.speed * delta);
      this.audio.setEngine(moved);
      if (!moved) player.slideTimer = 0;
    } else {
      player.sliding = false;
      this.audio.setEngine(false);
      this.snapTank(player);
    }

    if (this.controls.has("fire") || player.fireBufferedUntil > performance.now()) {
      if (this.fire(player)) player.fireBufferedUntil = 0;
    }
  }

  isTankOnIce(tank) {
    const centerX = clamp(Math.floor((tank.x + 8) / CELL), 0, GRID_SIZE - 1);
    const centerY = clamp(Math.floor((tank.y + 8) / CELL), 0, GRID_SIZE - 1);
    return this.grid[centerY][centerX] === TERRAIN.ICE;
  }

  updatePowerUp(delta) {
    this.freezeTimer = Math.max(0, this.freezeTimer - delta);
    if (this.shovelTimer > 0) {
      this.shovelTimer = Math.max(0, this.shovelTimer - delta);
      if (this.shovelTimer === 0) installBaseWall(this.grid, TERRAIN.BRICK);
    }

    if (!this.powerUp) return;
    this.powerUp.timer -= delta;
    if (this.powerUp.timer <= 0) {
      this.powerUp = null;
      return;
    }
    if (this.player.alive && overlap(this.tankRect(this.player), {
      x: this.powerUp.x,
      y: this.powerUp.y,
      w: 16,
      h: 16,
    })) {
      this.collectPowerUp(this.powerUp.type);
      this.addImpact(this.powerUp.x + 8, this.powerUp.y + 8, "small");
      this.powerUp = null;
    }
  }

  spawnPowerUp() {
    const positions = [
      [2, 2], [8, 2], [14, 2], [20, 2],
      [4, 7], [10, 7], [16, 7], [22, 7],
      [2, 13], [8, 13], [14, 13], [20, 13],
      [4, 19], [10, 19], [16, 19], [22, 19],
    ];
    const start = Math.floor(this.random() * positions.length);
    let selected = [12, 12];
    for (let offset = 0; offset < positions.length; offset += 1) {
      const position = positions[(start + offset) % positions.length];
      const [col, row] = position;
      const cells = [
        this.grid[row]?.[col], this.grid[row]?.[col + 1],
        this.grid[row + 1]?.[col], this.grid[row + 1]?.[col + 1],
      ];
      if (cells.every((terrain) => ![TERRAIN.BRICK, TERRAIN.STEEL, TERRAIN.WATER].includes(terrain))) {
        selected = position;
        break;
      }
    }
    this.powerUp = {
      type: POWER_UP_TYPES[Math.floor(this.random() * POWER_UP_TYPES.length)],
      x: selected[0] * CELL,
      y: selected[1] * CELL,
      timer: 12,
    };
  }

  collectPowerUp(type) {
    this.addScore(500);
    this.audio.play("powerup");
    if (type === "grenade") {
      for (const enemy of this.enemies) {
        if (enemy.dead || !enemy.alive) continue;
        enemy.dead = true;
        enemy.alive = false;
        this.addImpact(enemy.x + 8, enemy.y + 8, "large");
      }
      this.audio.play("explosion");
    } else if (type === "helmet") {
      this.player.shieldTimer = 10;
    } else if (type === "shovel") {
      this.shovelTimer = 12;
      installBaseWall(this.grid, TERRAIN.STEEL);
    } else if (type === "star") {
      this.player.power = Math.min(3, this.player.power + 1);
    } else if (type === "tank") {
      this.lives += 1;
      this.audio.play("life");
    } else if (type === "clock") {
      this.freezeTimer = 10;
    }
    this.updateDomState(true);
  }

  addScore(points) {
    const previous = this.score;
    const previousHighScore = this.highScore;
    this.score += points;
    this.highScore = Math.max(this.highScore, this.score);
    if (this.highScore !== previousHighScore) this.storeHighScore();
    if (!this.bonusLifeAwarded && previous < 20000 && this.score >= 20000) {
      this.bonusLifeAwarded = true;
      this.lives += 1;
      this.audio.play("life");
    }
  }

  updateEnemySpawns(delta) {
    if (this.freezeTimer > 0) return;
    if (this.remainingToSpawn <= 0 || this.enemies.length >= 4) return;
    this.spawnCooldown -= delta;
    if (this.spawnCooldown <= 0) {
      if (!this.spawnEnemy()) this.spawnCooldown = 0.35;
    }
  }

  spawnEnemy() {
    const spawnColumns = [0, 12, 24];
    for (let attempt = 0; attempt < spawnColumns.length; attempt += 1) {
      const index = (this.spawnCursor + attempt) % spawnColumns.length;
      const x = spawnColumns[index] * CELL;
      const candidate = { x, y: 0, w: TANK_SIZE, h: TANK_SIZE };
      const blocked = this.enemies.some((enemy) => enemy.alive && overlap(candidate, this.tankRect(enemy)));
      if (blocked || (this.player.alive && overlap(candidate, this.tankRect(this.player)))) continue;

      const sequenceIndex = this.enemySequence;
      const type = this.enemyQueue[sequenceIndex] || "basic";
      const spec = ENEMY_SPECS[type];
      const difficulty = DIFFICULTIES[this.difficulty];
      const enemy = {
        id: `enemy-${this.enemySequence}`,
        team: "enemy",
        type,
        typeIndex: ENEMY_TYPES.indexOf(type),
        x,
        y: 0,
        dir: DIR.DOWN,
        speed: spec.speed * difficulty.speed,
        alive: true,
        dead: false,
        hp: spec.hp,
        maxHp: spec.hp,
        scoreValue: spec.score,
        bulletSpeed: spec.bulletSpeed,
        powerUpCarrier: POWER_UP_CARRIER_INDICES.includes(sequenceIndex),
        spawnTimer: 0.72,
        shieldTimer: 0,
        fireCooldown: (0.8 + this.random()) * difficulty.fireInterval,
        aiTimer: 0.5 + this.random(),
        power: 0,
      };
      this.enemies.push(enemy);
      this.enemySequence += 1;
      this.remainingToSpawn -= 1;
      this.spawnCursor = (index + 1) % spawnColumns.length;
      this.spawnCooldown = difficulty.spawnInterval;
      return true;
    }
    return false;
  }

  updateEnemies(delta) {
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.dead) continue;
      if (enemy.spawnTimer > 0) {
        enemy.spawnTimer -= delta;
        continue;
      }

      if (this.freezeTimer > 0) continue;

      enemy.fireCooldown -= delta;
      enemy.aiTimer -= delta;
      if (enemy.aiTimer <= 0) {
        enemy.aiTimer = 0.45 + this.random() * 1.25;
        if (this.random() < 0.36) enemy.dir = this.chooseEnemyDirection(enemy);
      }

      const moved = this.moveTank(enemy, enemy.dir, enemy.speed * delta);
      if (!moved) {
        enemy.dir = this.chooseEnemyDirection(enemy, true);
        enemy.aiTimer = 0.18;
      }

      if (enemy.fireCooldown <= 0) {
        this.fire(enemy);
        enemy.fireCooldown = (0.9 + this.random() * 1.45) * DIFFICULTIES[this.difficulty].fireInterval;
      }
    }
  }

  chooseEnemyDirection(enemy, forced = false) {
    const alignedWithPlayer = this.player.alive && Math.abs(this.player.x - enemy.x) < 5;
    const alignedWithBase = Math.abs(12 * CELL - enemy.x) < 5;
    const choices = [];
    if (alignedWithPlayer && this.player.y > enemy.y) choices.push(DIR.DOWN);
    if (alignedWithBase && enemy.y < 18 * CELL) choices.push(DIR.DOWN);
    choices.push(DIR.DOWN, enemy.dir, DIR.LEFT, DIR.RIGHT, DIR.UP);

    // Rotating the weighted list keeps the original downward pressure without
    // making every tank choose the base-facing direction on each decision.
    const offset = Math.floor(this.random() * choices.length);
    const ordered = [...choices.slice(offset), ...choices.slice(0, offset)];
    for (const direction of ordered) {
      const vector = VECTORS[direction];
      if (this.canTankOccupy(enemy, enemy.x + vector.x * 2, enemy.y + vector.y * 2)) return direction;
    }
    return (enemy.dir + 2) % 4;
  }

  moveTank(tank, direction, distance) {
    if (tank.spawnTimer > 0 || !tank.alive) return false;
    if (tank.dir !== direction) {
      tank.dir = direction;
      if (direction === DIR.UP || direction === DIR.DOWN) {
        const target = Math.round(tank.x / CELL) * CELL;
        if (Math.abs(target - tank.x) <= 3.5) tank.x = target;
      } else {
        const target = Math.round(tank.y / CELL) * CELL;
        if (Math.abs(target - tank.y) <= 3.5) tank.y = target;
      }
    }

    const vector = VECTORS[direction];
    const steps = Math.max(1, Math.ceil(distance / 1.5));
    const amount = distance / steps;
    let moved = false;
    for (let step = 0; step < steps; step += 1) {
      const nextX = tank.x + vector.x * amount;
      const nextY = tank.y + vector.y * amount;
      if (!this.canTankOccupy(tank, nextX, nextY)) break;
      tank.x = nextX;
      tank.y = nextY;
      moved = true;
    }
    return moved;
  }

  snapTank(tank) {
    const epsilon = 0.55;
    if (tank.dir === DIR.UP || tank.dir === DIR.DOWN) {
      const target = Math.round(tank.x / CELL) * CELL;
      if (Math.abs(target - tank.x) < epsilon) tank.x = target;
    } else {
      const target = Math.round(tank.y / CELL) * CELL;
      if (Math.abs(target - tank.y) < epsilon) tank.y = target;
    }
  }

  canTankOccupy(tank, x, y) {
    if (x < 0 || y < 0 || x + TANK_SIZE > FIELD_SIZE || y + TANK_SIZE > FIELD_SIZE) return false;
    const rect = { x: x + 1, y: y + 1, w: 14, h: 14 };
    const minX = Math.floor(rect.x / CELL);
    const maxX = Math.floor((rect.x + rect.w - 0.01) / CELL);
    const minY = Math.floor(rect.y / CELL);
    const maxY = Math.floor((rect.y + rect.h - 0.01) / CELL);
    for (let row = minY; row <= maxY; row += 1) {
      for (let col = minX; col <= maxX; col += 1) {
        const terrain = this.grid[row]?.[col];
        if ([TERRAIN.BRICK, TERRAIN.STEEL, TERRAIN.WATER].includes(terrain)) return false;
      }
    }

    if (this.baseAlive && overlap(rect, this.baseRect())) return false;
    const tanks = [this.player, ...this.enemies];
    for (const other of tanks) {
      if (other === tank || !other?.alive || other.dead || other.spawnTimer > 0) continue;
      if (overlap(rect, this.tankRect(other))) return false;
    }
    return true;
  }

  tankRect(tank) {
    return { x: tank.x + 1, y: tank.y + 1, w: 14, h: 14 };
  }

  baseRect() {
    return { x: 12 * CELL, y: 24 * CELL, w: 16, h: 16 };
  }

  fire(tank) {
    if (!tank.alive || tank.spawnTimer > 0 || tank.fireCooldown > 0 || this.state !== "playing") return false;
    const bulletLimit = tank.team === "player" && tank.power >= 2 ? 2 : 1;
    const activeBullets = this.bullets.filter((bullet) => !bullet.dead && bullet.ownerId === tank.id).length;
    if (activeBullets >= bulletLimit) return false;

    const vector = VECTORS[tank.dir];
    this.bullets.push({
      ownerId: tank.id,
      team: tank.team,
      x: tank.x + 8 + vector.x * 10,
      y: tank.y + 8 + vector.y * 10,
      dir: tank.dir,
      speed: tank.team === "player" ? (tank.power >= 1 ? 210 : 150) : tank.bulletSpeed,
      power: tank.power,
      dead: false,
    });
    tank.fireCooldown = tank.team === "player" ? 0.18 : 0.35;
    if (tank.team === "player") this.audio.play("shoot");
    return true;
  }

  updateBullets(delta) {
    for (const bullet of this.bullets) {
      if (bullet.dead) continue;
      const vector = VECTORS[bullet.dir];
      const distance = bullet.speed * delta;
      const steps = Math.max(1, Math.ceil(distance / 2));
      for (let step = 0; step < steps && !bullet.dead; step += 1) {
        bullet.x += vector.x * (distance / steps);
        bullet.y += vector.y * (distance / steps);
        this.resolveBulletWorld(bullet);
      }
    }

    for (let first = 0; first < this.bullets.length; first += 1) {
      const a = this.bullets[first];
      if (a.dead) continue;
      for (let second = first + 1; second < this.bullets.length; second += 1) {
        const b = this.bullets[second];
        if (b.dead || a.team === b.team) continue;
        if (Math.abs(a.x - b.x) < 4 && Math.abs(a.y - b.y) < 4) {
          a.dead = true;
          b.dead = true;
          this.addImpact((a.x + b.x) / 2, (a.y + b.y) / 2, "small");
        }
      }
    }
  }

  resolveBulletWorld(bullet) {
    if (bullet.x < 0 || bullet.y < 0 || bullet.x >= FIELD_SIZE || bullet.y >= FIELD_SIZE) {
      bullet.dead = true;
      this.addImpact(clamp(bullet.x, 1, FIELD_SIZE - 1), clamp(bullet.y, 1, FIELD_SIZE - 1), "small");
      return;
    }

    const bulletRect = { x: bullet.x - 2, y: bullet.y - 2, w: 4, h: 4 };
    if (this.baseAlive && overlap(bulletRect, this.baseRect())) {
      bullet.dead = true;
      this.destroyBase();
      return;
    }

    const col = clamp(Math.floor(bullet.x / CELL), 0, GRID_SIZE - 1);
    const row = clamp(Math.floor(bullet.y / CELL), 0, GRID_SIZE - 1);
    const terrain = this.grid[row][col];
    if (terrain === TERRAIN.BRICK) {
      this.grid[row][col] = TERRAIN.EMPTY;
      bullet.dead = true;
      this.audio.play("brick");
      this.addImpact(bullet.x, bullet.y, "small");
      return;
    }
    if (terrain === TERRAIN.STEEL) {
      if (bullet.team === "player" && bullet.power >= 3) this.grid[row][col] = TERRAIN.EMPTY;
      bullet.dead = true;
      this.audio.play("steel");
      this.addImpact(bullet.x, bullet.y, "small");
      return;
    }

    if (bullet.team === "player") {
      for (const enemy of this.enemies) {
        if (!enemy.alive || enemy.dead || enemy.spawnTimer > 0) continue;
        if (overlap(bulletRect, this.tankRect(enemy))) {
          bullet.dead = true;
          this.hitEnemy(enemy);
          return;
        }
      }
    } else if (this.player.alive && this.player.shieldTimer <= 0 && overlap(bulletRect, this.tankRect(this.player))) {
      bullet.dead = true;
      this.hitPlayer();
    }
  }

  hitEnemy(enemy) {
    if (enemy.powerUpCarrier) {
      enemy.powerUpCarrier = false;
      this.spawnPowerUp();
    }
    enemy.hp -= 1;
    if (enemy.hp > 0) {
      this.audio.play("steel");
      this.addImpact(enemy.x + 8, enemy.y + 8, "small");
      return;
    }
    enemy.dead = true;
    enemy.alive = false;
    this.kills[enemy.typeIndex] += 1;
    this.addScore(enemy.scoreValue);
    this.addImpact(enemy.x + 8, enemy.y + 8, "large");
    this.audio.play("explosion");
  }

  hitPlayer() {
    if (!this.player.alive || this.player.shieldTimer > 0) return;
    this.addImpact(this.player.x + 8, this.player.y + 8, "large");
    this.player.alive = false;
    this.player.power = 0;
    this.player.respawnTimer = 1.15;
    this.lives -= 1;
    this.audio.play("explosion");
    if (this.lives <= 0) this.endGame("PLAYER DESTROYED");
    this.updateDomState(true);
  }

  destroyBase() {
    if (!this.baseAlive) return;
    this.baseAlive = false;
    this.addImpact(13 * CELL, 25 * CELL, "base");
    this.audio.play("base");
    this.endGame("BASE DESTROYED");
  }

  endGame(reason) {
    this.state = "gameOver";
    this.gameOverReason = reason;
    this.gameOverTimer = 0;
    this.clearControls();
    this.audio.stopEngine();
    if (reason !== "BASE DESTROYED") this.audio.play("gameover");
    this.updateDomState(true);
  }

  addImpact(x, y, size) {
    this.effects.push({ x, y, size, timer: size === "small" ? 0.16 : 0.48, duration: size === "small" ? 0.16 : 0.48 });
  }

  updateEffects(delta) {
    for (const effect of this.effects) effect.timer -= delta;
    this.effects = this.effects.filter((effect) => effect.timer > 0);
  }

  draw() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    if (this.state === "title") {
      this.drawTitle();
      return;
    }

    if (this.state === "stageResult") {
      this.drawStageResult();
      return;
    }

    this.drawBattlefield();
    if (this.state === "stageIntro") this.drawStageIntro();
    if (this.state === "paused") this.drawPause();
    if (this.state === "gameOver") this.drawGameOver();
  }

  drawTitle() {
    const ctx = this.ctx;
    this.drawText("I-", 24, 17, COLORS.white, 8, "left");
    this.drawText(String(this.score).padStart(7, " "), 42, 17, COLORS.white, 8, "left");
    this.drawText("HI-", 123, 17, COLORS.red, 8, "left");
    this.drawText(String(this.highScore), 153, 17, COLORS.white, 8, "left");

    ctx.fillStyle = COLORS.orange;
    ctx.fillRect(28, 43, 200, 47);
    ctx.fillStyle = COLORS.black;
    for (let y = 47; y < 88; y += 8) {
      const offset = ((y - 47) / 8) % 2 ? 5 : 0;
      for (let x = 30 + offset; x < 225; x += 16) ctx.fillRect(x, y, 7, 2);
    }
    this.drawText("BATTLE", 128, 64, COLORS.cream, 25, "center", true);
    this.drawText("CITY", 128, 86, COLORS.cream, 25, "center", true);

    const touch = window.matchMedia("(pointer: coarse)").matches;
    this.drawTankSprite({ x: 66, y: 163, dir: DIR.RIGHT, team: "player", spawnTimer: 0, power: 0 }, false);
    this.drawText(touch ? "PRESS START" : "PRESS ENTER", 139, 175, COLORS.yellowLight, 8, "center");
    this.drawText("© 1985 STYLE / HTML5", 128, 211, COLORS.gray, 7, "center");
  }

  drawBattlefield() {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.border;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(FIELD_X, FIELD_Y, FIELD_SIZE, FIELD_SIZE);

    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        const terrain = this.grid[row][col];
        if (terrain !== TERRAIN.FOREST) this.drawTerrainCell(col, row, terrain);
      }
    }

    this.drawBase();
    if (this.player.alive) this.drawTankSprite(this.player);
    for (const enemy of this.enemies) if (enemy.alive) this.drawTankSprite(enemy);
    if (this.powerUp) this.drawPowerUp(this.powerUp);
    for (const bullet of this.bullets) if (!bullet.dead) this.drawBullet(bullet);
    for (const effect of this.effects) this.drawEffect(effect);

    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        if (this.grid[row][col] === TERRAIN.FOREST) this.drawTerrainCell(col, row, TERRAIN.FOREST);
      }
    }
    this.drawHud();
  }

  drawTerrainCell(col, row, terrain) {
    if (terrain === TERRAIN.EMPTY) return;
    const ctx = this.ctx;
    const x = FIELD_X + col * CELL;
    const y = FIELD_Y + row * CELL;
    if (terrain === TERRAIN.BRICK) {
      ctx.fillStyle = COLORS.orange;
      ctx.fillRect(x, y, 8, 8);
      ctx.fillStyle = COLORS.orangeLight;
      ctx.fillRect(x, y, 8, 2);
      ctx.fillRect(x, y + 4, 8, 1);
      ctx.fillStyle = COLORS.black;
      ctx.fillRect(x + 3, y, 1, 4);
      ctx.fillRect(x + 6, y + 4, 1, 4);
    } else if (terrain === TERRAIN.STEEL) {
      ctx.fillStyle = COLORS.grayDark;
      ctx.fillRect(x, y, 8, 8);
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(x + 1, y + 1, 5, 1);
      ctx.fillRect(x + 1, y + 1, 1, 5);
      ctx.fillStyle = COLORS.gray;
      ctx.fillRect(x + 2, y + 2, 5, 5);
      ctx.fillStyle = COLORS.grayDark;
      ctx.fillRect(x + 6, y + 2, 1, 5);
      ctx.fillRect(x + 2, y + 6, 5, 1);
    } else if (terrain === TERRAIN.WATER) {
      ctx.fillStyle = COLORS.blue;
      ctx.fillRect(x, y, 8, 8);
      ctx.fillStyle = COLORS.blueLight;
      const shift = (this.frame >> 4) % 2;
      ctx.fillRect(x + (shift ? 0 : 2), y + 2, 5, 1);
      ctx.fillRect(x + (shift ? 2 : 0), y + 6, 5, 1);
    } else if (terrain === TERRAIN.FOREST) {
      ctx.fillStyle = COLORS.green;
      ctx.fillRect(x, y, 8, 8);
      ctx.fillStyle = COLORS.greenLight;
      ctx.fillRect(x + 1, y + 1, 2, 2);
      ctx.fillRect(x + 5, y + 2, 2, 2);
      ctx.fillRect(x + 3, y + 5, 2, 2);
      ctx.fillStyle = "#004800";
      ctx.fillRect(x, y + 4, 2, 2);
      ctx.fillRect(x + 6, y + 6, 2, 2);
    } else if (terrain === TERRAIN.ICE) {
      ctx.fillStyle = "#b8d8f8";
      ctx.fillRect(x, y, 8, 8);
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(x + 1, y + 1, 5, 1);
      ctx.fillRect(x + 4, y + 5, 3, 1);
    }
  }

  drawTankSprite(tank, offsetField = true) {
    const ctx = this.ctx;
    const x = (offsetField ? FIELD_X : 0) + tank.x;
    const y = (offsetField ? FIELD_Y : 0) + tank.y;

    if (tank.spawnTimer > 0) {
      const phase = Math.floor(tank.spawnTimer * 18) % 4;
      ctx.strokeStyle = phase % 2 ? COLORS.white : COLORS.yellow;
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x + 2 + phase), Math.round(y + 2 + phase), 12 - phase * 2, 12 - phase * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(Math.round(x + 7), Math.round(y + 2), 2, 12);
      ctx.fillRect(Math.round(x + 2), Math.round(y + 7), 12, 2);
      return;
    }

    const isPlayer = tank.team === "player";
    let primary = isPlayer ? COLORS.yellow : COLORS.gray;
    let highlight = isPlayer ? COLORS.yellowLight : COLORS.white;
    let dark = isPlayer ? "#a84800" : COLORS.grayDark;
    if (!isPlayer && tank.type === "fast") {
      primary = COLORS.white;
      highlight = COLORS.gray;
      dark = COLORS.grayDark;
    } else if (!isPlayer && tank.type === "power") {
      primary = "#d8d8d8";
      highlight = COLORS.white;
      dark = "#705030";
    } else if (!isPlayer && tank.type === "armor") {
      const armorPalette = {
        4: [COLORS.green, COLORS.greenLight, "#004000"],
        3: [COLORS.yellow, COLORS.yellowLight, "#985000"],
        2: [COLORS.gray, COLORS.white, COLORS.grayDark],
        1: [COLORS.orange, COLORS.orangeLight, "#701800"],
      };
      [primary, highlight, dark] = armorPalette[tank.hp] || armorPalette[1];
    }
    if (!isPlayer && tank.powerUpCarrier && (this.frame >> 3) % 2 === 0) {
      primary = COLORS.red;
      highlight = COLORS.white;
      dark = COLORS.orange;
    }
    const angle = [0, Math.PI / 2, Math.PI, -Math.PI / 2][tank.dir];

    ctx.save();
    ctx.translate(Math.round(x + 8), Math.round(y + 8));
    ctx.rotate(angle);
    ctx.fillStyle = dark;
    ctx.fillRect(-7, -7, 4, 14);
    ctx.fillRect(4, -7, 4, 14);
    ctx.fillStyle = primary;
    const trackShift = (this.frame >> 3) % 2;
    for (let mark = -6 + trackShift * 2; mark < 7; mark += 4) {
      ctx.fillRect(-6, mark, 2, 2);
      ctx.fillRect(5, mark, 2, 2);
    }
    if (!isPlayer && tank.type === "fast") {
      ctx.fillRect(-3, -6, 7, 12);
      ctx.fillRect(-1, -8, 3, 5);
      ctx.fillStyle = highlight;
      ctx.fillRect(-1, -5, 2, 4);
      ctx.fillRect(-2, 2, 4, 2);
    } else if (!isPlayer && tank.type === "armor") {
      ctx.fillRect(-5, -5, 11, 11);
      ctx.fillRect(-2, -8, 5, 6);
      ctx.fillStyle = highlight;
      ctx.fillRect(-3, -4, 6, 3);
      ctx.fillRect(-4, 2, 3, 3);
      ctx.fillRect(2, 2, 3, 3);
    } else {
      ctx.fillRect(-4, -5, 9, 11);
      ctx.fillRect(-2, -8, tank.type === "power" ? 5 : 4, tank.type === "power" ? 7 : 6);
      ctx.fillStyle = highlight;
      ctx.fillRect(-2, -4, 3, 3);
      ctx.fillRect(-3, 1, 2, 3);
    }
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(1, 2, 2, 2);
    ctx.restore();

    if (isPlayer && tank.shieldTimer > 0 && (this.frame >> 2) % 2 === 0) {
      ctx.strokeStyle = COLORS.white;
      ctx.strokeRect(Math.round(x), Math.round(y), 15, 15);
      ctx.strokeStyle = COLORS.blueLight;
      ctx.strokeRect(Math.round(x + 2), Math.round(y + 2), 11, 11);
    }
  }

  drawBullet(bullet) {
    const ctx = this.ctx;
    const x = Math.round(FIELD_X + bullet.x);
    const y = Math.round(FIELD_Y + bullet.y);
    ctx.fillStyle = COLORS.white;
    if (bullet.dir === DIR.UP || bullet.dir === DIR.DOWN) ctx.fillRect(x - 1, y - 2, 3, 5);
    else ctx.fillRect(x - 2, y - 1, 5, 3);
    ctx.fillStyle = COLORS.yellow;
    ctx.fillRect(x, y, 1, 1);
  }

  drawPowerUp(powerUp) {
    const ctx = this.ctx;
    const x = Math.round(FIELD_X + powerUp.x);
    const y = Math.round(FIELD_Y + powerUp.y);
    const blink = powerUp.timer < 3 && (this.frame >> 3) % 2 === 0;
    if (blink) return;
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(x, y, 16, 16);
    ctx.fillStyle = COLORS.red;
    ctx.fillRect(x + 2, y + 2, 12, 12);
    ctx.fillStyle = COLORS.white;

    if (powerUp.type === "grenade") {
      ctx.fillRect(x + 5, y + 6, 7, 6);
      ctx.fillRect(x + 7, y + 4, 4, 3);
      ctx.fillRect(x + 10, y + 3, 3, 2);
    } else if (powerUp.type === "helmet") {
      ctx.fillRect(x + 4, y + 5, 8, 2);
      ctx.fillRect(x + 3, y + 7, 10, 4);
      ctx.fillStyle = COLORS.red;
      ctx.fillRect(x + 5, y + 8, 6, 3);
    } else if (powerUp.type === "shovel") {
      ctx.fillRect(x + 7, y + 3, 2, 8);
      ctx.fillRect(x + 5, y + 9, 6, 3);
      ctx.fillRect(x + 6, y + 12, 4, 1);
    } else if (powerUp.type === "star") {
      ctx.fillRect(x + 7, y + 3, 2, 10);
      ctx.fillRect(x + 3, y + 6, 10, 3);
      ctx.fillRect(x + 5, y + 4, 6, 7);
    } else if (powerUp.type === "tank") {
      ctx.fillRect(x + 4, y + 5, 8, 7);
      ctx.fillRect(x + 7, y + 3, 2, 5);
      ctx.fillStyle = COLORS.red;
      ctx.fillRect(x + 6, y + 7, 4, 3);
    } else if (powerUp.type === "clock") {
      ctx.fillRect(x + 4, y + 4, 8, 8);
      ctx.fillStyle = COLORS.red;
      ctx.fillRect(x + 6, y + 6, 4, 4);
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(x + 7, y + 5, 2, 4);
      ctx.fillRect(x + 8, y + 8, 3, 2);
    }
  }

  drawEffect(effect) {
    const ctx = this.ctx;
    const progress = 1 - effect.timer / effect.duration;
    const x = Math.round(FIELD_X + effect.x);
    const y = Math.round(FIELD_Y + effect.y);
    const radius = effect.size === "small" ? 3 + progress * 3 : 4 + progress * 10;
    ctx.fillStyle = progress < 0.5 ? COLORS.white : COLORS.orange;
    ctx.fillRect(Math.round(x - radius), y - 1, Math.round(radius * 2), 3);
    ctx.fillRect(x - 1, Math.round(y - radius), 3, Math.round(radius * 2));
    ctx.fillStyle = COLORS.yellow;
    ctx.fillRect(Math.round(x - radius * 0.55), Math.round(y - radius * 0.55), Math.round(radius * 1.1), Math.round(radius * 1.1));
  }

  drawBase() {
    const ctx = this.ctx;
    const x = FIELD_X + 12 * CELL;
    const y = FIELD_Y + 24 * CELL;
    ctx.fillStyle = this.baseAlive ? COLORS.yellowLight : COLORS.grayDark;
    ctx.fillRect(x, y, 16, 16);
    ctx.fillStyle = COLORS.black;
    if (this.baseAlive) {
      ctx.fillRect(x + 2, y + 3, 3, 8);
      ctx.fillRect(x + 11, y + 3, 3, 8);
      ctx.fillRect(x + 5, y + 6, 6, 7);
      ctx.fillRect(x + 7, y + 2, 2, 5);
      ctx.fillStyle = COLORS.orange;
      ctx.fillRect(x + 6, y + 12, 4, 2);
    } else {
      ctx.fillRect(x + 2, y + 3, 12, 3);
      ctx.fillRect(x + 5, y + 1, 3, 13);
      ctx.fillRect(x + 10, y + 8, 4, 3);
    }
  }

  drawHud() {
    const ctx = this.ctx;
    const left = 224;
    const totalRemaining = this.remainingToSpawn + this.enemies.filter((enemy) => !enemy.dead).length;
    for (let index = 0; index < totalRemaining; index += 1) {
      const x = left + 4 + (index % 2) * 10;
      const y = 24 + Math.floor(index / 2) * 8;
      ctx.fillStyle = COLORS.black;
      ctx.fillRect(x + 2, y, 4, 7);
      ctx.fillRect(x, y + 1, 2, 5);
      ctx.fillRect(x + 6, y + 1, 2, 5);
      ctx.fillRect(x + 3, y - 1, 2, 3);
    }

    this.drawText("IP", left + 4, 151, COLORS.black, 8, "left", true);
    this.drawMiniTank(left + 4, 159, COLORS.black);
    this.drawText(String(this.lives), left + 15, 168, COLORS.black, 8, "left", true);
    this.drawFlag(left + 6, 183);
    this.drawText(String(this.stage), left + 11, 207, COLORS.black, 8, "center", true);
  }

  drawMiniTank(x, y, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.fillRect(x, y + 1, 8, 6);
    ctx.fillRect(x + 3, y - 1, 2, 4);
    ctx.fillStyle = COLORS.border;
    ctx.fillRect(x + 2, y + 2, 4, 3);
  }

  drawFlag(x, y) {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(x, y, 2, 17);
    ctx.fillRect(x + 2, y + 1, 12, 8);
    ctx.fillStyle = COLORS.border;
    ctx.fillRect(x + 4, y + 3, 8, 4);
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(x + 5, y + 4, 3, 2);
  }

  drawStageIntro() {
    const ctx = this.ctx;
    if (this.stateTimer > 0.64) {
      ctx.fillStyle = COLORS.border;
      ctx.fillRect(FIELD_X, FIELD_Y, FIELD_SIZE, FIELD_SIZE);
      this.drawText(`STAGE ${this.stage}`, FIELD_X + FIELD_SIZE / 2, 123, COLORS.black, 10, "center", true);
      return;
    }
    const cover = Math.ceil((this.stateTimer / 0.64) * (FIELD_SIZE / 2));
    ctx.fillStyle = COLORS.border;
    ctx.fillRect(FIELD_X, FIELD_Y, FIELD_SIZE, cover);
    ctx.fillRect(FIELD_X, FIELD_Y + FIELD_SIZE - cover, FIELD_SIZE, cover);
  }

  drawStageResult() {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    this.drawText("HI-SCORE", 72, 23, COLORS.red, 8, "left");
    this.drawText(String(this.highScore).padStart(7, " "), 188, 23, COLORS.yellowLight, 8, "right");
    this.drawText(`STAGE ${this.stage}`, 128, 47, COLORS.white, 8, "center");
    this.drawText("I-PLAYER", 39, 67, COLORS.red, 8, "left");
    this.drawText(String(this.score).padStart(7, " "), 136, 67, COLORS.yellowLight, 8, "right");

    const labels = [100, 200, 300, 400];
    const types = ["basic", "fast", "power", "armor"];
    let tallyBudget = Math.min(
      this.kills.reduce((sum, value) => sum + value, 0),
      Math.floor(Math.max(0, this.resultElapsed - 0.45) / 0.11),
    );
    const shownKills = this.kills.map((count) => {
      const shown = Math.min(count, tallyBudget);
      tallyBudget -= shown;
      return shown;
    });

    labels.forEach((value, index) => {
      const y = 94 + index * 28;
      const points = shownKills[index] * value;
      this.drawText(String(points).padStart(5, " "), 89, y, COLORS.white, 8, "right");
      this.drawText("PTS", 96, y, COLORS.white, 8, "left");
      this.drawText(String(shownKills[index]).padStart(2, " "), 161, y, COLORS.white, 8, "right");
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(168, y - 5, 8, 2);
      ctx.fillRect(174, y - 7, 2, 6);
      this.drawTankSprite({
        x: 186,
        y: y - 14,
        dir: DIR.UP,
        team: "enemy",
        type: types[index],
        hp: index === 3 ? 4 : 1,
        spawnTimer: 0,
        powerUpCarrier: false,
      }, false);
    });

    const total = shownKills.reduce((sum, value) => sum + value, 0);
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(67, 202, 111, 1);
    this.drawText("TOTAL", 70, 222, COLORS.white, 8, "left");
    this.drawText(String(total).padStart(2, " "), 161, 222, COLORS.white, 8, "right");
  }

  drawPause() {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(FIELD_X, FIELD_Y + 86, FIELD_SIZE, 36);
    this.drawText("PAUSE", FIELD_X + FIELD_SIZE / 2, FIELD_Y + 108, COLORS.yellowLight, 11, "center", true);
  }

  drawGameOver() {
    const ctx = this.ctx;
    const rise = Math.min(1, this.gameOverTimer / 1.15);
    const targetY = FIELD_Y + 96;
    const textY = Math.round(FIELD_Y + FIELD_SIZE + 12 + (targetY - FIELD_Y - FIELD_SIZE - 12) * rise);
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(FIELD_X, FIELD_Y + 66, FIELD_SIZE, 79);
    this.drawText("GAME OVER", FIELD_X + FIELD_SIZE / 2, textY, COLORS.red, 12, "center", true);
    if (rise >= 1) {
      this.drawText(this.gameOverReason || "MISSION FAILED", FIELD_X + FIELD_SIZE / 2, FIELD_Y + 117, COLORS.white, 7, "center");
      if ((this.frame >> 5) % 2 === 0) {
        this.drawText(window.matchMedia("(pointer: coarse)").matches ? "START TO RETRY" : "ENTER TO RETRY", FIELD_X + FIELD_SIZE / 2, FIELD_Y + 137, COLORS.gray, 7, "center");
      }
    }
  }

  drawText(value, x, y, color = COLORS.white, size = 8, align = "left", bold = false) {
    const scale = size >= 20 ? 3 : size >= 10 ? 2 : 1;
    drawPixelText(this.ctx, value, x, y - 7 * scale, {
      color,
      scale,
      spacing: 1,
      align,
      shadow: bold ? COLORS.black : null,
      shadowOffset: scale,
    });
  }

  updateDomState(force) {
    const snapshot = this.getSnapshot();
    this.difficultyMenu.hidden = !["title", "gameOver"].includes(this.state);
    this.canvas.dataset.state = snapshot.state;
    this.canvas.dataset.stage = String(snapshot.stage);
    this.canvas.dataset.lives = String(snapshot.lives);
    this.canvas.dataset.enemies = String(snapshot.remainingEnemies);
    this.canvas.dataset.score = String(snapshot.score);

    const stateDescriptions = {
      title: "标题画面。左右键选择难度，按 Enter 开始。",
      stageIntro: `第 ${this.stage} 关准备。`,
      playing: `第 ${this.stage} 关，剩余 ${snapshot.remainingEnemies} 辆敌军，${this.lives} 条命，得分 ${this.score}。`,
      paused: "游戏已暂停。",
      stageResult: `第 ${this.stage} 关完成，得分 ${this.score}。`,
      gameOver: `游戏结束：${this.gameOverReason || "任务失败"}。得分 ${this.score}。`,
    };
    const description = stateDescriptions[this.state];
    if (force || description !== this.announcedState) {
      statusNode.textContent = description;
      this.announcedState = description;
    }
  }

  getSnapshot() {
    return {
      state: this.state,
      difficulty: this.difficulty,
      stage: this.stage,
      score: this.score,
      highScore: this.highScore,
      lives: this.lives,
      baseAlive: this.baseAlive,
      remainingEnemies: this.remainingToSpawn + this.enemies.filter((enemy) => !enemy.dead).length,
      enemiesOnField: this.enemies.filter((enemy) => !enemy.dead).length,
      bullets: this.bullets.filter((bullet) => !bullet.dead).length,
      powerUp: this.powerUp ? {
        type: this.powerUp.type,
        x: this.powerUp.x,
        y: this.powerUp.y,
        remaining: Math.round(this.powerUp.timer * 10) / 10,
      } : null,
      freezeTimer: Math.round(this.freezeTimer * 10) / 10,
      shovelTimer: Math.round(this.shovelTimer * 10) / 10,
      kills: [...this.kills],
      enemies: this.enemies.filter((enemy) => !enemy.dead).map((enemy) => ({
        type: enemy.type,
        hp: enemy.hp,
        carrier: enemy.powerUpCarrier,
        x: Math.round(enemy.x),
        y: Math.round(enemy.y),
        direction: enemy.dir,
        spawning: enemy.spawnTimer > 0,
      })),
      player: {
        alive: this.player.alive,
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        direction: this.player.dir,
        power: this.player.power,
        shield: Math.round(this.player.shieldTimer * 10) / 10,
        sliding: this.player.slideTimer > 0,
      },
      terrain: {
        bricks: countTerrain(this.grid, TERRAIN.BRICK),
        steel: countTerrain(this.grid, TERRAIN.STEEL),
        water: countTerrain(this.grid, TERRAIN.WATER),
        forest: countTerrain(this.grid, TERRAIN.FOREST),
        ice: countTerrain(this.grid, TERRAIN.ICE),
      },
    };
  }
}

const game = new BattleCityGame(canvas);
window.__battleCity = game;

export { BattleCityGame };
