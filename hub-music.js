(() => {
  'use strict';

  // MIDI note numbers -> Hz helper (0 = rest)
  function midiToHz(midi) {
    return midi ? 440 * Math.pow(2, (midi - 69) / 12) : 0;
  }

  // 5 distinct 32-step (2-bar, 16th-note) retro chiptune loops
  const TRACKS = [
    {
      id: 'tetrix',
      title: 'NEON TETRIX',
      subtitle: 'CLASSIC PULSE',
      bpm: 138,
      accent: '#38bdf8',
      leadWave: 'square',
      // Upbeat classic block-drop minor/major arcade hook
      lead: [
        76, 0, 71, 72, 74, 0, 72, 71, 69, 0, 69, 72, 76, 0, 74, 72,
        71, 0, 71, 72, 74, 0, 76, 0, 72, 0, 69, 0, 69, 0, 0, 0
      ],
      bass: [
        40, 52, 40, 52, 40, 52, 40, 52, 45, 57, 45, 57, 45, 57, 45, 57,
        44, 56, 44, 56, 40, 52, 40, 52, 45, 57, 45, 57, 45, 52, 45, 0
      ]
    },
    {
      id: 'snake',
      title: 'CYBER SNAKE',
      subtitle: 'SYNTH ARPEGGIO',
      bpm: 126,
      accent: '#4ade80',
      leadWave: 'square',
      // Hypnotic minor-key retro arpeggio groove
      lead: [
        64, 67, 71, 76, 74, 71, 67, 71, 64, 67, 71, 79, 76, 74, 71, 67,
        62, 66, 69, 74, 72, 69, 66, 69, 64, 67, 71, 76, 71, 0, 67, 0
      ],
      bass: [
        40, 40, 52, 40, 40, 40, 52, 40, 36, 36, 48, 36, 38, 38, 50, 38,
        38, 38, 50, 38, 38, 38, 50, 38, 40, 40, 52, 40, 40, 47, 40, 0
      ]
    },
    {
      id: 'breaker',
      title: 'PIXEL BREAKER',
      subtitle: 'ARCADE BOUNCE',
      bpm: 134,
      accent: '#fbbf24',
      leadWave: 'triangle',
      // Bright energetic C-major chiptune bounce
      lead: [
        72, 0, 76, 79, 0, 76, 72, 0, 74, 77, 81, 0, 79, 0, 74, 0,
        76, 79, 84, 0, 81, 79, 76, 0, 74, 72, 74, 76, 72, 0, 0, 0
      ],
      bass: [
        48, 0, 60, 48, 48, 0, 60, 48, 41, 0, 53, 41, 43, 0, 55, 43,
        45, 0, 57, 45, 41, 0, 53, 41, 43, 55, 43, 55, 48, 0, 43, 0
      ]
    },
    {
      id: 'racing',
      title: 'TURBO HIGHWAY',
      subtitle: 'OUTRUN 8-BIT',
      bpm: 148,
      accent: '#fb7185',
      leadWave: 'sawtooth',
      // Fast driving highway melody
      lead: [
        69, 69, 76, 0, 74, 72, 71, 0, 69, 72, 76, 0, 79, 76, 74, 0,
        72, 72, 79, 0, 77, 76, 74, 0, 71, 74, 76, 74, 72, 71, 69, 0
      ],
      bass: [
        45, 45, 45, 57, 45, 45, 45, 57, 41, 41, 41, 53, 41, 41, 41, 53,
        36, 36, 36, 48, 36, 36, 36, 48, 43, 43, 43, 55, 40, 40, 52, 40
      ]
    },
    {
      id: 'shooter',
      title: 'GALACTIC BOSS',
      subtitle: 'STARFIGHTER MIX',
      bpm: 140,
      accent: '#c084fc',
      leadWave: 'square',
      // Heroic dramatic boss-battle chiptune
      lead: [
        64, 0, 67, 69, 71, 0, 76, 0, 74, 72, 71, 69, 71, 0, 67, 0,
        64, 0, 67, 69, 72, 0, 79, 0, 78, 76, 74, 71, 76, 0, 0, 0
      ],
      bass: [
        40, 40, 52, 40, 43, 43, 55, 43, 45, 45, 57, 45, 43, 43, 55, 43,
        40, 40, 52, 40, 48, 48, 60, 48, 47, 47, 59, 47, 40, 40, 52, 0
      ]
    }
  ];

  const STORAGE_KEY = 'brick_arcade_bgm_track';
  let trackIndex = 0;
  try {
    const saved = parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10);
    if (!Number.isNaN(saved) && saved >= 0 && saved < TRACKS.length) {
      trackIndex = saved;
    }
  } catch (_) {
    // Ignore storage errors
  }

  let isPlaying = false;
  let pausedByHidden = false;
  let step = 0;
  let nextStepTime = 0;
  let timerId = null;
  let bgmBus = null;
  let noiseBuffer = null;
  const listeners = new Set();

  function emit() {
    const state = getState();
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch (_) {
        // Ignore listener errors
      }
    });
  }

  function ensureBgmBus() {
    const fx = window.soundFX;
    if (!fx) return null;
    const ctx = fx._ensureContext();
    if (!ctx) return null;

    if (!bgmBus) {
      bgmBus = ctx.createGain();
      bgmBus.gain.value = 0.28;
      bgmBus.connect(fx.masterGain || ctx.destination);
    }
    if (!noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.06);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
    }
    return { ctx, bus: bgmBus };
  }

  function scheduleNote(ctx, bus, freq, when, dur, wave, peakGain) {
    if (!freq) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, when);

    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.linearRampToValueAtTime(peakGain, when + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc.connect(amp);
    amp.connect(bus);
    osc.start(when);
    osc.stop(when + dur + 0.015);
  }

  function scheduleHat(ctx, bus, when, strong) {
    if (!noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(strong ? 2600 : 5200, when);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(strong ? 0.14 : 0.055, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + (strong ? 0.055 : 0.03));

    src.connect(filter);
    filter.connect(amp);
    amp.connect(bus);
    src.start(when);
  }

  function scheduleStep(stepIdx, when) {
    const audio = ensureBgmBus();
    if (!audio) return;
    const { ctx, bus } = audio;
    const track = TRACKS[trackIndex];
    const stepSec = 60 / track.bpm / 4;

    const leadMidi = track.lead[stepIdx % track.lead.length];
    const bassMidi = track.bass[stepIdx % track.bass.length];

    if (leadMidi) {
      const leadGain = track.leadWave === 'sawtooth' ? 0.16 : (track.leadWave === 'triangle' ? 0.28 : 0.18);
      scheduleNote(ctx, bus, midiToHz(leadMidi), when, stepSec * 0.85, track.leadWave, leadGain);
    }
    if (bassMidi) {
      scheduleNote(ctx, bus, midiToHz(bassMidi), when, stepSec * 0.8, 'triangle', 0.28);
    }

    // Crisp retro beat: kick-snare-hat pattern across 16th steps
    if (stepIdx % 4 === 2) {
      scheduleHat(ctx, bus, when, true);
    } else if (stepIdx % 2 === 1) {
      scheduleHat(ctx, bus, when, false);
    }
  }

  function pumpScheduler() {
    if (!isPlaying) return;
    const fx = window.soundFX;
    if (!fx || !fx.ctx || fx.ctx.state !== 'running') return;

    const track = TRACKS[trackIndex];
    const stepSec = 60 / track.bpm / 4;
    const horizon = fx.ctx.currentTime + 0.14;

    if (nextStepTime < fx.ctx.currentTime - 0.1) {
      nextStepTime = fx.ctx.currentTime + 0.02;
    }

    while (nextStepTime < horizon) {
      scheduleStep(step, nextStepTime);
      nextStepTime += stepSec;
      step = (step + 1) % 32;
    }
  }

  function startLoop() {
    const fx = window.soundFX;
    if (!fx) return false;
    if (!fx.enabled || fx.volume <= 0) {
      fx.setEnabled(true);
    }
    const audio = ensureBgmBus();
    if (!audio) return false;

    const begin = () => {
      if (!isPlaying) return;
      nextStepTime = audio.ctx.currentTime + 0.03;
      if (!timerId) {
        timerId = window.setInterval(pumpScheduler, 45);
      }
      pumpScheduler();
    };

    isPlaying = true;
    pausedByHidden = false;
    emit();

    if (audio.ctx.state === 'suspended') {
      audio.ctx.resume().then(begin).catch(() => {});
    } else {
      begin();
    }
    return true;
  }

  function pause() {
    isPlaying = false;
    pausedByHidden = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    emit();
  }

  function toggle() {
    if (isPlaying) {
      pause();
    } else {
      startLoop();
    }
  }

  function next() {
    trackIndex = (trackIndex + 1) % TRACKS.length;
    step = 0;
    try {
      localStorage.setItem(STORAGE_KEY, String(trackIndex));
    } catch (_) {
      // Ignore storage errors
    }
    if (isPlaying) {
      const fx = window.soundFX;
      if (fx && fx.ctx) nextStepTime = fx.ctx.currentTime + 0.03;
      emit();
    } else {
      startLoop();
    }
  }

  function getState() {
    return {
      isPlaying,
      trackIndex,
      totalTracks: TRACKS.length,
      track: TRACKS[trackIndex]
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isPlaying) {
      pausedByHidden = true;
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    } else if (!document.hidden && pausedByHidden && isPlaying) {
      pausedByHidden = false;
      startLoop();
    }
  });

  window.addEventListener('pagehide', () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  });

  window.HubMusic = {
    tracks: TRACKS,
    getState,
    play: startLoop,
    pause,
    toggle,
    next,
    onChange
  };
})();
