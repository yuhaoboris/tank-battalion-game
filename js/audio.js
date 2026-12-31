const MASTER_VOLUME = 0.42;
const SAMPLES = ["engine", "shoot", "brick", "steel", "explosion", "base"];

export class RetroAudio {
  constructor() {
    this.enabled = true;
    this.context = null;
    this.master = null;
    this.samples = new Map();
    this.engine = null;
    this.moving = null;
    this.engineGain = null;
  }

  async unlock() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.enabled ? MASTER_VOLUME : 0;
      this.master.connect(this.context.destination);
      for (const name of SAMPLES) void this.loadSample(name);
    }
    if (["suspended", "interrupted"].includes(this.context.state)) {
      try {
        await this.context.resume();
      } catch {
        return false;
      }
    }
    return this.context.state === "running";
  }

  async loadSample(name) {
    try {
      const response = await fetch(new URL(`../assets/audio/${name}.wav`, import.meta.url));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
      this.samples.set(name, buffer);
      if (name === "engine" && this.engine) {
        this.engine.stop();
        this.engine = null;
        this.setEngine(this.moving);
      }
    } catch (error) {
      console.warn(`Using synthesized audio for ${name}`, error);
    }
  }

  sampleSource(buffer) {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this.stopEngine();
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(enabled ? MASTER_VOLUME : 0, this.context.currentTime, 0.015);
    }
  }

  setEngine(active) {
    if (!this.context || !this.enabled || (this.engine && this.moving === active)) return;
    const buffer = this.samples.get("engine");
    if (!this.engine) {
      if (!this.engineGain) {
        this.engineGain = this.context.createGain();
        this.engineGain.gain.value = 0;
        this.engineGain.connect(this.master);
      }
      this.engine = buffer ? this.sampleSource(buffer) : this.context.createOscillator();
      if (buffer) this.engine.loop = true;
      else this.engine.type = "square";
      this.engine.connect(this.engineGain);
      this.engine.start();
    }
    this.moving = active;
    const now = this.context.currentTime;
    const pitch = buffer ? this.engine.playbackRate : this.engine.frequency;
    pitch.setTargetAtTime((active ? 1.4 : 1) * (buffer ? 1 : 80), now, 0.035);
    this.engineGain.gain.setTargetAtTime(active ? 0.19 : 0.09, now, 0.025);
  }

  stopEngine() {
    if (!this.engine) return;
    const now = this.context.currentTime;
    this.engineGain.gain.setTargetAtTime(0, now, 0.01);
    this.engine.stop(now + 0.05);
    this.engine = null;
    this.moving = null;
  }

  tone(frequency, duration, options = {}) {
    if (!this.context || !this.master || !this.enabled) return;
    const {
      type = "square",
      volume = 0.32,
      slideTo = frequency,
      delay = 0,
    } = options;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(1, frequency), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.008, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
    gain.gain.linearRampToValueAtTime(0, start + duration + 0.01);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.015);
  }

  play(name) {
    if (!this.enabled || !this.context) return;
    const buffer = this.samples.get(name);
    if (buffer) {
      const source = this.sampleSource(buffer);
      source.connect(this.master);
      source.start();
      return;
    }
    if (name === "shoot") {
      this.tone(310, 0.07, { slideTo: 105, volume: 0.28 });
    } else if (name === "brick") {
      this.tone(130, 0.055, { type: "sawtooth", slideTo: 75, volume: 0.2 });
    } else if (name === "steel") {
      this.tone(920, 0.045, { slideTo: 620, volume: 0.18 });
      this.tone(1200, 0.035, { slideTo: 760, delay: 0.035, volume: 0.14 });
    } else if (name === "explosion") {
      this.tone(105, 0.24, { type: "sawtooth", slideTo: 32, volume: 0.42 });
      this.tone(68, 0.28, { type: "square", slideTo: 24, volume: 0.22 });
    } else if (name === "base") {
      this.tone(90, 0.42, { type: "sawtooth", slideTo: 20, volume: 0.55 });
      this.tone(52, 0.5, { type: "square", slideTo: 18, delay: 0.08, volume: 0.3 });
    } else if (name === "powerup") {
      [330, 440, 660, 880].forEach((frequency, index) => {
        this.tone(frequency, 0.075, { delay: index * 0.065, volume: 0.22 });
      });
    } else if (name === "life") {
      [523, 659, 784, 1047].forEach((frequency, index) => {
        this.tone(frequency, 0.11, { delay: index * 0.095, volume: 0.24 });
      });
    } else if (name === "stage") {
      [196, 247, 294, 392].forEach((frequency, index) => {
        this.tone(frequency, 0.12, { delay: index * 0.105, volume: 0.2 });
      });
    } else if (name === "clear") {
      [392, 523, 659, 784].forEach((frequency, index) => {
        this.tone(frequency, 0.15, { delay: index * 0.12, volume: 0.22 });
      });
    } else if (name === "gameover") {
      [330, 247, 196, 147].forEach((frequency, index) => {
        this.tone(frequency, 0.2, { delay: index * 0.16, slideTo: frequency * 0.82, volume: 0.24 });
      });
    } else if (name === "pause") {
      this.tone(440, 0.06, { volume: 0.18 });
      this.tone(330, 0.06, { delay: 0.07, volume: 0.18 });
    } else if (name === "tally") {
      this.tone(740, 0.035, { slideTo: 620, volume: 0.12 });
    }
  }
}
