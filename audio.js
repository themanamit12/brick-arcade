/**
 * Procedural Web Audio API sound synthesizer for Tetrix.
 * Requires zero external audio files and safely unlocks on first user gesture.
 */
class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    try {
      const saved = localStorage.getItem('tetrix_sound');
      if (saved !== null) this.enabled = saved === '1';
    } catch (_) {
      // Ignore storage restrictions
    }
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    try {
      localStorage.setItem('tetrix_sound', this.enabled ? '1' : '0');
    } catch (_) {
      // Ignore storage restrictions
    }
    if (this.enabled) this.unlock();
  }

  playTone({ freq = 440, endFreq = null, duration = 0.08, type = 'sine', gain = 0.08, delay = 0 }) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  move() {
    this.playTone({ freq: 240, endFreq: 210, duration: 0.035, type: 'triangle', gain: 0.035 });
  }

  rotate() {
    this.playTone({ freq: 380, endFreq: 560, duration: 0.055, type: 'sine', gain: 0.055 });
  }

  hold() {
    this.playTone({ freq: 330, endFreq: 495, duration: 0.075, type: 'triangle', gain: 0.05 });
  }

  softDrop() {
    this.playTone({ freq: 180, endFreq: 140, duration: 0.028, type: 'sine', gain: 0.025 });
  }

  hardDrop() {
    this.playTone({ freq: 150, endFreq: 55, duration: 0.11, type: 'triangle', gain: 0.11 });
    this.playTone({ freq: 420, endFreq: 180, duration: 0.06, type: 'sine', gain: 0.04 });
  }

  lock() {
    this.playTone({ freq: 165, endFreq: 110, duration: 0.055, type: 'sine', gain: 0.04 });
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
        endFreq: n * 1.03,
        duration: 0.14,
        type: 'triangle',
        gain: 0.075,
        delay: idx * 0.045
      });
    });
  }

  levelUp() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: 0.18,
        type: 'sine',
        gain: 0.065,
        delay: idx * 0.055
      });
    });
  }

  gameOver() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        endFreq: n * 0.92,
        duration: 0.22,
        type: 'sawtooth',
        gain: 0.045,
        delay: idx * 0.11
      });
    });
  }
}

window.soundFX = new SoundFX();
