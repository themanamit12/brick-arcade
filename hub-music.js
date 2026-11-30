(() => {
  'use strict';

  function midiToHz(midi) {
    return midi ? 440 * Math.pow(2, (midi - 69) / 12) : 0;
  }

  // 6 catchy 64-step (4-bar, 16th-note) retro chiptune themes matching each Brick Arcade game
  const TRACKS = [
    {
      id: 'tetrix',
      title: 'TETRIX THEME',
      subtitle: 'CLASSIC PULSE',
      bpm: 136,
      accent: '#38bdf8',
      leadWave: 'square',
      lead: [
        76, 0, 71, 72, 74, 0, 72, 71, 69, 0, 69, 72, 76, 0, 74, 72,
        71, 0, 0, 72, 74, 0, 76, 0, 72, 0, 69, 0, 69, 0, 0, 0,
        0, 74, 0, 77, 81, 0, 79, 77, 76, 0, 0, 72, 76, 0, 74, 72,
        71, 0, 71, 72, 74, 0, 76, 0, 72, 0, 69, 0, 69, 0, 0, 0
      ],
      bass: [
        40, 52, 40, 52, 40, 52, 40, 52, 45, 57, 45, 57, 45, 57, 45, 57,
        40, 52, 40, 52, 40, 52, 40, 52, 45, 57, 45, 57, 45, 52, 45, 0,
        38, 50, 38, 50, 38, 50, 38, 50, 36, 48, 36, 48, 36, 48, 36, 48,
        40, 52, 40, 52, 40, 52, 40, 52, 45, 57, 45, 57, 45, 52, 45, 0
      ],
      chords: [
        [64, 68, 71], [57, 60, 64], [64, 68, 71], [57, 60, 64],
        [62, 65, 69], [60, 64, 67], [64, 68, 71], [57, 60, 64]
      ]
    },
    {
      id: 'snake',
      title: 'NEON SNAKE',
      subtitle: 'JUNGLE GROOVE',
      bpm: 124,
      accent: '#4ade80',
      leadWave: 'square',
      lead: [
        64, 67, 71, 76, 0, 74, 71, 67, 64, 67, 71, 74, 76, 0, 71, 0,
        72, 0, 67, 64, 67, 72, 76, 0, 74, 0, 69, 66, 69, 74, 78, 0,
        79, 0, 76, 71, 76, 79, 78, 76, 74, 0, 71, 67, 71, 74, 76, 0,
        72, 0, 76, 74, 0, 71, 69, 67, 66, 0, 69, 67, 64, 0, 0, 0
      ],
      bass: [
        40, 0, 40, 52, 40, 0, 52, 40, 40, 0, 40, 52, 40, 0, 47, 40,
        36, 0, 36, 48, 36, 0, 48, 36, 38, 0, 38, 50, 38, 0, 50, 38,
        40, 0, 40, 52, 43, 0, 43, 55, 43, 0, 43, 55, 40, 0, 52, 40,
        36, 0, 36, 48, 38, 0, 38, 50, 38, 0, 47, 0, 40, 0, 0, 0
      ],
      chords: [
        [64, 67, 71], [64, 67, 71], [60, 64, 67], [62, 66, 69],
        [64, 67, 71], [67, 71, 74], [60, 64, 67], [62, 66, 69]
      ]
    },
    {
      id: 'breaker',
      title: 'BRICK BREAKER',
      subtitle: 'SUNNY BOUNCE',
      bpm: 132,
      accent: '#fbbf24',
      leadWave: 'triangle',
      lead: [
        67, 72, 76, 0, 79, 0, 76, 72, 74, 76, 79, 0, 76, 0, 72, 0,
        74, 79, 83, 0, 81, 79, 74, 0, 72, 76, 81, 0, 79, 0, 76, 0,
        77, 81, 84, 0, 81, 77, 72, 0, 76, 79, 84, 0, 79, 0, 76, 0,
        74, 77, 81, 0, 79, 77, 76, 74, 72, 0, 76, 79, 72, 0, 0, 0
      ],
      bass: [
        48, 0, 60, 48, 48, 0, 60, 48, 48, 0, 60, 48, 48, 0, 55, 48,
        43, 0, 55, 43, 43, 0, 55, 43, 45, 0, 57, 45, 45, 0, 57, 45,
        41, 0, 53, 41, 41, 0, 53, 41, 48, 0, 60, 48, 48, 0, 60, 48,
        41, 0, 53, 41, 43, 0, 55, 43, 48, 55, 48, 55, 48, 0, 0, 0
      ],
      chords: [
        [60, 64, 67], [60, 64, 67], [59, 62, 67], [60, 64, 69],
        [60, 65, 69], [60, 64, 67], [60, 65, 69], [59, 62, 67]
      ]
    },
    {
      id: 'racing',
      title: 'BRICK RACING',
      subtitle: 'TURBO OUTRUN',
      bpm: 146,
      accent: '#fb7185',
      leadWave: 'sawtooth',
      lead: [
        69, 0, 69, 76, 0, 74, 72, 71, 69, 0, 72, 76, 0, 81, 79, 76,
        77, 0, 72, 69, 72, 77, 76, 72, 77, 0, 76, 72, 69, 0, 0, 0,
        79, 0, 76, 72, 76, 79, 81, 79, 76, 0, 72, 76, 79, 0, 76, 0,
        74, 0, 79, 0, 78, 79, 83, 0, 81, 79, 76, 74, 76, 0, 0, 0
      ],
      bass: [
        45, 45, 57, 45, 45, 45, 57, 45, 45, 45, 57, 45, 45, 45, 57, 45,
        41, 41, 53, 41, 41, 41, 53, 41, 41, 41, 53, 41, 41, 41, 53, 41,
        36, 36, 48, 36, 36, 36, 48, 36, 36, 36, 48, 36, 36, 36, 48, 36,
        43, 43, 55, 43, 43, 43, 55, 43, 40, 40, 52, 40, 40, 40, 52, 0
      ],
      chords: [
        [60, 64, 69], [60, 64, 69], [60, 65, 69], [60, 65, 69],
        [60, 64, 67], [60, 64, 67], [59, 62, 67], [59, 64, 67]
      ]
    },
    {
      id: 'shooter',
      title: 'SPACE SHOOTER',
      subtitle: 'STARFIGHTER MIX',
      bpm: 138,
      accent: '#c084fc',
      leadWave: 'square',
      lead: [
        76, 0, 71, 76, 79, 0, 78, 76, 71, 0, 76, 79, 83, 0, 79, 0,
        72, 0, 76, 79, 84, 0, 83, 81, 81, 0, 78, 74, 81, 0, 79, 78,
        76, 0, 79, 83, 88, 0, 86, 83, 84, 0, 79, 76, 79, 0, 76, 0,
        78, 0, 81, 79, 78, 0, 75, 71, 76, 0, 79, 78, 76, 0, 0, 0
      ],
      bass: [
        40, 40, 52, 40, 40, 40, 52, 40, 40, 40, 52, 40, 40, 40, 52, 40,
        36, 36, 48, 36, 36, 36, 48, 36, 38, 38, 50, 38, 38, 38, 50, 38,
        40, 40, 52, 40, 40, 40, 52, 40, 36, 36, 48, 36, 36, 36, 48, 36,
        38, 38, 50, 38, 35, 35, 47, 35, 40, 40, 52, 40, 40, 0, 0, 0
      ],
      chords: [
        [64, 67, 71], [64, 67, 71], [60, 64, 67], [62, 66, 69],
        [64, 67, 71], [60, 64, 67], [62, 66, 69], [59, 63, 66]
      ]
    },
    {
      id: 'tank',
      title: 'TANK BATTLE',
      subtitle: 'IRON SQUAD',
      bpm: 128,
      accent: '#a3e635',
      leadWave: 'square',
      lead: [
        67, 67, 71, 74, 79, 0, 74, 0, 76, 74, 71, 67, 69, 0, 74, 0,
        76, 0, 71, 67, 76, 0, 79, 0, 81, 79, 76, 72, 74, 0, 0, 0,
        71, 74, 79, 0, 78, 74, 69, 0, 71, 74, 79, 0, 81, 0, 78, 0,
        79, 0, 76, 72, 74, 0, 78, 81, 79, 0, 74, 71, 67, 0, 0, 0
      ],
      bass: [
        43, 0, 55, 43, 43, 0, 55, 43, 43, 0, 55, 43, 38, 0, 50, 38,
        40, 0, 52, 40, 40, 0, 52, 40, 36, 0, 48, 36, 38, 50, 38, 0,
        43, 0, 55, 43, 38, 0, 50, 38, 43, 0, 55, 43, 38, 0, 50, 38,
        36, 0, 48, 36, 38, 0, 50, 38, 43, 55, 43, 50, 43, 0, 0, 0
      ],
      chords: [
        [59, 62, 67], [59, 62, 67], [59, 64, 67], [60, 64, 69],
        [59, 62, 67], [62, 66, 69], [60, 64, 67], [59, 62, 67]
      ]
    }
  ];

  const STORAGE_KEY = 'brick_arcade_bgm_track';
  const GAME_BGM_KEY = 'brick_arcade_game_bgm';
  const GAME_KEY_TO_TRACK = {
    tetrix_best: 'tetrix',
    snake_best: 'snake',
    breaker_best: 'breaker',
    racing_best: 'racing',
    shooter_best: 'shooter',
    tank_best: 'tank'
  };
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
  let pendingAutoPlay = false;
  let bgmLevel = 0.28;
  let step = 0;
  let nextStepTime = 0;
  let timerId = null;
  let bgmBus = null;
  let warmFilter = null;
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
      bgmBus.gain.value = bgmLevel;

      // Gentle low-pass keeps chiptune leads warm and pleasant on speakers/headphones
      warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 3400;
      warmFilter.Q.value = 0.7;

      warmFilter.connect(bgmBus);
      bgmBus.connect(fx.masterGain || ctx.destination);
    }
    if (!noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.08);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.4);
      }
    }
    return { ctx, bus: bgmBus, synthBus: warmFilter };
  }

  function scheduleNote(ctx, dest, freq, when, dur, wave, peakGain) {
    if (!freq) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, when);

    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.linearRampToValueAtTime(peakGain, when + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc.connect(amp);
    amp.connect(dest);
    osc.start(when);
    osc.stop(when + dur + 0.018);
  }

  function scheduleKick(ctx, dest, when) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.085);

    amp.gain.setValueAtTime(0.32, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);

    osc.connect(amp);
    amp.connect(dest);
    osc.start(when);
    osc.stop(when + 0.12);
  }

  function scheduleDrumNoise(ctx, dest, when, isSnare) {
    if (!noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = isSnare ? 'bandpass' : 'highpass';
    filter.frequency.setValueAtTime(isSnare ? 1900 : 5600, when);
    filter.Q.value = isSnare ? 0.9 : 0.7;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(isSnare ? 0.12 : 0.045, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + (isSnare ? 0.07 : 0.03));

    src.connect(filter);
    filter.connect(amp);
    amp.connect(dest);
    src.start(when);
  }

  function scheduleStep(stepIdx, when) {
    const audio = ensureBgmBus();
    if (!audio) return;
    const { ctx, bus, synthBus } = audio;
    const track = TRACKS[trackIndex];
    const stepSec = 60 / track.bpm / 4;

    const leadMidi = track.lead[stepIdx % track.lead.length];
    const bassMidi = track.bass[stepIdx % track.bass.length];

    if (leadMidi) {
      const leadGain = track.leadWave === 'sawtooth' ? 0.14 : (track.leadWave === 'triangle' ? 0.25 : 0.15);
      // Check if next step is a rest so held notes ring slightly longer
      const nextIsRest = track.lead[(stepIdx + 1) % track.lead.length] === 0;
      const dur = nextIsRest ? stepSec * 1.55 : stepSec * 0.88;
      scheduleNote(ctx, synthBus, midiToHz(leadMidi), when, dur, track.leadWave, leadGain);
    }

    if (bassMidi) {
      scheduleNote(ctx, bus, midiToHz(bassMidi), when, stepSec * 0.85, 'triangle', 0.27);
    }

    // Sparkle chord arpeggio every 8th note (even steps)
    if (stepIdx % 2 === 0 && track.chords && track.chords.length) {
      const chordIdx = Math.floor(stepIdx / 8) % track.chords.length;
      const triad = track.chords[chordIdx];
      const arpNote = triad[Math.floor(stepIdx / 2) % triad.length];
      scheduleNote(ctx, synthBus, midiToHz(arpNote), when, stepSec * 1.25, 'triangle', 0.085);
    }

    // Punchy arcade beat: kick on 0 & 8, snare on 4 & 12, soft hats on off-beats
    const beatStep = stepIdx % 16;
    if (beatStep === 0 || beatStep === 8 || beatStep === 10) {
      scheduleKick(ctx, bus, when);
    }
    if (beatStep === 4 || beatStep === 12) {
      scheduleDrumNoise(ctx, bus, when, true);
    } else if (beatStep % 2 === 1) {
      scheduleDrumNoise(ctx, bus, when, false);
    }
  }

  function pumpScheduler() {
    if (!isPlaying) return;
    const fx = window.soundFX;
    if (!fx || !fx.ctx || fx.ctx.state !== 'running') return;

    const track = TRACKS[trackIndex];
    const stepSec = 60 / track.bpm / 4;
    const horizon = fx.ctx.currentTime + 0.15;

    if (nextStepTime < fx.ctx.currentTime - 0.1) {
      nextStepTime = fx.ctx.currentTime + 0.02;
    }

    while (nextStepTime < horizon) {
      scheduleStep(step, nextStepTime);
      nextStepTime += stepSec;
      step = (step + 1) % 64;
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
    pendingAutoPlay = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    emit();
  }

  function toggle() {
    pendingAutoPlay = false;
    if (isPlaying) {
      pause();
    } else {
      startLoop();
    }
  }

  function setTrackById(id, persist = true) {
    const idx = TRACKS.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    trackIndex = idx;
    step = 0;
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, String(trackIndex));
      } catch (_) {
        // Ignore storage errors
      }
    }
    if (isPlaying) {
      const fx = window.soundFX;
      if (fx && fx.ctx) nextStepTime = fx.ctx.currentTime + 0.03;
    }
    emit();
    return true;
  }

  function tryAutoPlay() {
    const fx = window.soundFX;
    if (!fx || !fx.enabled || fx.volume <= 0) return;
    const audio = ensureBgmBus();
    if (!audio) return;

    const activate = () => {
      if (audio.ctx.state !== 'running') return false;
      pendingAutoPlay = false;
      cleanupGestureListeners();
      if (!isPlaying) startLoop();
      return true;
    };

    const gestureEvents = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mouseup', 'keydown', 'click'];
    function cleanupGestureListeners() {
      gestureEvents.forEach((evt) => {
        window.removeEventListener(evt, onFirstGesture, true);
      });
      if (audio.ctx && typeof audio.ctx.removeEventListener === 'function') {
        audio.ctx.removeEventListener('statechange', onCtxStateChange);
      }
    }

    function onCtxStateChange() {
      if (pendingAutoPlay) activate();
    }

    function onFirstGesture(e) {
      if (!pendingAutoPlay) {
        cleanupGestureListeners();
        return;
      }
      const target = e && e.target;
      if (target && target.closest && target.closest('#btn-bgm-toggle, #btn-bgm-next, #btn-sound, #btn-music')) {
        pendingAutoPlay = false;
        cleanupGestureListeners();
        return;
      }
      audio.ctx.resume().then(() => {
        if (pendingAutoPlay) activate();
      }).catch(() => {});
    }

    if (activate()) return;

    pendingAutoPlay = true;
    emit();

    if (audio.ctx && typeof audio.ctx.addEventListener === 'function') {
      audio.ctx.addEventListener('statechange', onCtxStateChange);
    }

    audio.ctx.resume().then(() => {
      if (pendingAutoPlay) activate();
    }).catch(() => {});

    gestureEvents.forEach((evt) => {
      window.addEventListener(evt, onFirstGesture, { capture: true, passive: true });
    });
  }

  function next() {
    pendingAutoPlay = false;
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
      waitingAutoPlay: pendingAutoPlay,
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

  function syncSoundButtonUI() {
    const fx = window.soundFX;
    const btnSound = document.getElementById('btn-sound');
    const slider = document.getElementById('sound-slider');
    if (!fx) return;
    const active = fx.enabled && fx.volume > 0;
    if (btnSound) {
      const onIcon = btnSound.querySelector('.icon-sound-on');
      const offIcon = btnSound.querySelector('.icon-sound-off');
      if (onIcon) onIcon.classList.toggle('hidden', !active);
      if (offIcon) offIcon.classList.toggle('hidden', active);
    }
    if (slider) {
      const pct = fx.enabled ? Math.round(fx.volume * 100) : 0;
      slider.value = String(pct);
      slider.style.setProperty('--vol', `${pct}%`);
    }
  }

  function initGamePageMusic() {
    if (document.getElementById('cart-player')) return;
    const card = document.querySelector('.overlay-card[data-top3-key]');
    if (!card) return;
    const trackId = GAME_KEY_TO_TRACK[card.dataset.top3Key];
    if (!trackId) return;

    bgmLevel = 0.2;
    if (bgmBus && window.soundFX && window.soundFX.ctx) {
      bgmBus.gain.setTargetAtTime(bgmLevel, window.soundFX.ctx.currentTime, 0.02);
    }
    setTrackById(trackId, false);

    let gameBgmEnabled = true;
    try {
      const saved = localStorage.getItem(GAME_BGM_KEY);
      if (saved !== null) gameBgmEnabled = saved === '1';
    } catch (_) {
      // Ignore storage errors
    }

    const btnMusic = document.getElementById('btn-music');
    function updateMusicBtn() {
      if (!btnMusic) return;
      const on = gameBgmEnabled;
      btnMusic.classList.toggle('is-on', on);
      btnMusic.classList.toggle('is-off', !on);
      btnMusic.setAttribute('aria-pressed', on ? 'true' : 'false');
      btnMusic.title = on ? 'Music: ON (Click to Mute)' : 'Music: OFF (Click to Play)';
      const onIcon = btnMusic.querySelector('.icon-music-on');
      const offIcon = btnMusic.querySelector('.icon-music-off');
      if (onIcon) onIcon.classList.toggle('hidden', !on);
      if (offIcon) offIcon.classList.toggle('hidden', on);
    }

    updateMusicBtn();

    if (btnMusic) {
      btnMusic.addEventListener('click', () => {
        gameBgmEnabled = !gameBgmEnabled;
        try {
          localStorage.setItem(GAME_BGM_KEY, gameBgmEnabled ? '1' : '0');
        } catch (_) {
          // Ignore storage errors
        }
        if (gameBgmEnabled) {
          startLoop();
          syncSoundButtonUI();
        } else {
          pause();
        }
        updateMusicBtn();
      });
    }

    if (gameBgmEnabled) {
      tryAutoPlay();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGamePageMusic);
  } else {
    initGamePageMusic();
  }

  window.HubMusic = {
    tracks: TRACKS,
    getState,
    play: startLoop,
    pause,
    toggle,
    next,
    setTrackById,
    tryAutoPlay,
    onChange
  };
})();
