/**
 * Procedural Web Audio API sound synthesizer for Tetrix.
 * Tuned for mobile/phone speakers with adjustable volume, limiter, and gesture unlock.
 */
class SoundFX {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.limiter = null;
    this.unlocked = false;
    this.enabled = true;
    this.volume = 0.85; // 0.0 to 1.0

    try {
      const savedEnabled = localStorage.getItem('tetrix_sound');
      if (savedEnabled !== null) this.enabled = savedEnabled === '1';
      const savedVol = localStorage.getItem('tetrix_volume');
      if (savedVol !== null) {
        const parsed = parseFloat(savedVol);
        if (!Number.isNaN(parsed)) {
          this.volume = Math.max(0, Math.min(1, parsed));
        }
      }
    } catch (_) {
      // Ignore storage restrictions
    }

    this._bindGlobalUnlock();
  }

  _bindGlobalUnlock() {
    const onGesture = () => {
      this.unlock();
    };
    const events = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click'];
    events.forEach((evt) => {
      window.addEventListener(evt, onGesture, { capture: true, passive: true });
    });
  }

  _effectiveGain() {
    if (!this.enabled || this.volume <= 0) return 0;
    // Curve tuned so 50%-100% is clearly audible even on small phone speakers
    return Math.pow(this.volume, 1.15) * 1.9;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {
      // Ignore unsupported audioSession
    }

    this.ctx = new AudioCtx();

    // Master gain feeds a gentle limiter before destination so high phone volumes stay clean
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this._effectiveGain();

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -4;
    this.limiter.knee.value = 8;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.1;

    this.masterGain.connect(this.limiter);
    this.limiter.connect(this.ctx.destination);

    return this.ctx;
  }

  unlock() {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        this._playSilentTick();
      }).catch(() => {});
    } else if (!this.unlocked) {
      this._playSilentTick();
    }
  }

  _playSilentTick() {
    if (this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const buffer = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.ctx.destination);
      src.start(0);
      this.unlocked = true;
    } catch (_) {
      // Ignore
    }
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    if (this.enabled && this.volume <= 0) {
      this.volume = 0.7;
      this._saveVolume();
    }
    try {
      localStorage.setItem('tetrix_sound', this.enabled ? '1' : '0');
    } catch (_) {
      // Ignore storage restrictions
    }
    this._syncMasterGain();
    if (this.enabled) this.unlock();
  }

  setVolume(value) {
    const clamped = Math.max(0, Math.min(1, Number(value) || 0));
    this.volume = clamped;
    this.enabled = clamped > 0;
    this._saveVolume();
    try {
      localStorage.setItem('tetrix_sound', this.enabled ? '1' : '0');
    } catch (_) {
      // Ignore storage restrictions
    }
    this._syncMasterGain();
    if (this.enabled) this.unlock();
  }

  _saveVolume() {
    try {
      localStorage.setItem('tetrix_volume', String(this.volume));
    } catch (_) {
      // Ignore storage restrictions
    }
  }

  _syncMasterGain() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this._effectiveGain(), this.ctx.currentTime, 0.012);
    }
  }

  playTone(opts) {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.enabled && this.volume > 0 && ctx.state === 'running') {
          this._scheduleTone(ctx, opts);
        }
      }).catch(() => {});
      return;
    }

    this._scheduleTone(ctx, opts);
  }

  _scheduleTone(ctx, { freq = 440, endFreq = null, duration = 0.1, type = 'triangle', gain = 0.28, delay = 0 }) {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    const attack = Math.min(0.008, duration * 0.18);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(this.masterGain || ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  start() {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: 0.13,
        type: 'triangle',
        gain: 0.28,
        delay: idx * 0.055
      });
    });
  }

  move() {
    // 440->360Hz cuts cleanly through small mobile speakers
    this.playTone({ freq: 440, endFreq: 360, duration: 0.055, type: 'triangle', gain: 0.22 });
  }

  rotate() {
    this.playTone({ freq: 520, endFreq: 780, duration: 0.085, type: 'triangle', gain: 0.28 });
  }

  hold() {
    this.playTone({ freq: 440, endFreq: 660, duration: 0.105, type: 'triangle', gain: 0.26 });
  }

  softDrop() {
    this.playTone({ freq: 340, endFreq: 260, duration: 0.05, type: 'triangle', gain: 0.18 });
  }

  hardDrop() {
    this.playTone({ freq: 260, endFreq: 95, duration: 0.14, type: 'triangle', gain: 0.42 });
    this.playTone({ freq: 680, endFreq: 310, duration: 0.08, type: 'square', gain: 0.14 });
  }

  lock() {
    this.playTone({ freq: 290, endFreq: 185, duration: 0.08, type: 'triangle', gain: 0.22 });
  }

  lineClear(lines, isTetrisOrTSpin) {
    const base = isTetrisOrTSpin ? 587.33 : 493.88; // D5 or B4
    const notes = lines >= 4
      ? [base, base * 1.25, base * 1.5, base * 2]
      : lines === 3
        ? [base, base * 1.25, base * 1.5]
        : lines === 2
          ? [base, base * 1.25]
          : [base, base * 1.18];

    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        endFreq: n * 1.04,
        duration: 0.19,
        type: 'triangle',
        gain: 0.34,
        delay: idx * 0.055
      });
    });
  }

  levelUp() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: 0.22,
        type: 'triangle',
        gain: 0.32,
        delay: idx * 0.06
      });
    });
  }

  gameOver() {
    const notes = [440, 392, 349.23, 293.66];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        endFreq: n * 0.92,
        duration: 0.26,
        type: 'sawtooth',
        gain: 0.22,
        delay: idx * 0.12
      });
    });
  }

  /* Shared Arcade SFX for Snake, Brick Breaker, Brick Racing, Space Shooter */
  eat(isBonus = false) {
    if (isBonus) {
      [659.25, 880, 1174.66].forEach((n, idx) => {
        this.playTone({ freq: n, duration: 0.11, type: 'triangle', gain: 0.28, delay: idx * 0.045 });
      });
    } else {
      this.playTone({ freq: 540, endFreq: 760, duration: 0.085, type: 'triangle', gain: 0.26 });
    }
  }

  turn() {
    this.playTone({ freq: 380, endFreq: 420, duration: 0.035, type: 'triangle', gain: 0.14 });
  }

  paddleHit() {
    this.playTone({ freq: 420, endFreq: 580, duration: 0.075, type: 'triangle', gain: 0.28 });
  }

  wallBounce() {
    this.playTone({ freq: 300, endFreq: 240, duration: 0.055, type: 'triangle', gain: 0.2 });
  }

  brickBreak(combo = 1) {
    const mult = Math.min(1.8, 1 + (combo - 1) * 0.08);
    this.playTone({ freq: 480 * mult, endFreq: 720 * mult, duration: 0.09, type: 'triangle', gain: 0.28 });
  }

  brickHit() {
    this.playTone({ freq: 240, endFreq: 190, duration: 0.06, type: 'square', gain: 0.18 });
  }

  powerup() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
      this.playTone({ freq: n, duration: 0.1, type: 'triangle', gain: 0.26, delay: idx * 0.04 });
    });
  }

  shoot() {
    this.playTone({ freq: 880, endFreq: 280, duration: 0.075, type: 'square', gain: 0.15 });
  }

  enemyHit() {
    this.playTone({ freq: 320, endFreq: 140, duration: 0.07, type: 'sawtooth', gain: 0.18 });
  }

  explode() {
    this.playTone({ freq: 180, endFreq: 55, duration: 0.22, type: 'sawtooth', gain: 0.28 });
    this.playTone({ freq: 340, endFreq: 90, duration: 0.14, type: 'square', gain: 0.16, delay: 0.02 });
  }

  crash() {
    this.playTone({ freq: 160, endFreq: 48, duration: 0.32, type: 'sawtooth', gain: 0.32 });
    this.playTone({ freq: 280, endFreq: 75, duration: 0.2, type: 'square', gain: 0.2, delay: 0.03 });
  }

  overtake() {
    this.playTone({ freq: 460, endFreq: 620, duration: 0.06, type: 'triangle', gain: 0.18 });
  }

  boost() {
    this.playTone({ freq: 260, endFreq: 520, duration: 0.12, type: 'sawtooth', gain: 0.14 });
  }
}

window.soundFX = new SoundFX();
