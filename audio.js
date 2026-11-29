/**
 * Procedural Web Audio API sound synthesizer for Tetrix.
 * Handles mobile/desktop autoplay unlocking, iOS audioSession, and master compression.
 */
class SoundFX {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.unlocked = false;
    this.enabled = true;

    try {
      const saved = localStorage.getItem('tetrix_sound');
      if (saved !== null) this.enabled = saved === '1';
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

    // Master chain: compressor -> masterGain -> destination
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.75;

    compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    this.compressor = compressor;

    return this.ctx;
  }

  unlock() {
    if (!this.enabled) return;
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
    try {
      localStorage.setItem('tetrix_sound', this.enabled ? '1' : '0');
    } catch (_) {
      // Ignore storage restrictions
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.enabled ? 0.75 : 0, this.ctx.currentTime);
    }
    if (this.enabled) this.unlock();
  }

  playTone(opts) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.enabled && ctx.state === 'running') {
          this._scheduleTone(ctx, opts);
        }
      }).catch(() => {});
      return;
    }

    this._scheduleTone(ctx, opts);
  }

  _scheduleTone(ctx, { freq = 440, endFreq = null, duration = 0.09, type = 'sine', gain = 0.18, delay = 0 }) {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
    }

    const attack = Math.min(0.01, duration * 0.2);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(this.compressor || ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  start() {
    const notes = [440, 554.37, 659.25];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: 0.12,
        type: 'triangle',
        gain: 0.18,
        delay: idx * 0.055
      });
    });
  }

  move() {
    this.playTone({ freq: 300, endFreq: 250, duration: 0.05, type: 'triangle', gain: 0.12 });
  }

  rotate() {
    this.playTone({ freq: 440, endFreq: 660, duration: 0.08, type: 'triangle', gain: 0.17 });
  }

  hold() {
    this.playTone({ freq: 349.23, endFreq: 523.25, duration: 0.1, type: 'triangle', gain: 0.17 });
  }

  softDrop() {
    this.playTone({ freq: 220, endFreq: 170, duration: 0.045, type: 'triangle', gain: 0.1 });
  }

  hardDrop() {
    this.playTone({ freq: 180, endFreq: 55, duration: 0.14, type: 'triangle', gain: 0.32 });
    this.playTone({ freq: 520, endFreq: 210, duration: 0.075, type: 'sine', gain: 0.14 });
  }

  lock() {
    this.playTone({ freq: 195, endFreq: 120, duration: 0.075, type: 'triangle', gain: 0.14 });
  }

  lineClear(lines, isTetrisOrTSpin) {
    const base = isTetrisOrTSpin ? 523.25 : 440; // C5 or A4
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
        duration: 0.18,
        type: 'triangle',
        gain: 0.24,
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
        gain: 0.22,
        delay: idx * 0.06
      });
    });
  }

  gameOver() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        endFreq: n * 0.92,
        duration: 0.26,
        type: 'sawtooth',
        gain: 0.14,
        delay: idx * 0.12
      });
    });
  }
}

window.soundFX = new SoundFX();
