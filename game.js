(() => {
  'use strict';

  // Fallback polyfill for older mobile WebViews lacking CanvasRenderingContext2D.roundRect
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = Math.min(Array.isArray(r) ? r[0] : r, Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + rad, y);
      this.arcTo(x + w, y, x + w, y + h, rad);
      this.arcTo(x + w, y + h, x, y + h, rad);
      this.arcTo(x, y + h, x, y, rad);
      this.arcTo(x, y, x + w, y, rad);
      this.closePath();
      return this;
    };
  }

  const COLS = 10;
  const VISIBLE_ROWS = 20;
  const BUFFER_ROWS = 4;
  const TOTAL_ROWS = VISIBLE_ROWS + BUFFER_ROWS;

  const LOCK_DELAY_MS = 500;
  const MAX_LOCK_RESETS = 15;
  const CLEAR_ANIM_MS = 260;
  const DAS_MS = 140;
  const ARR_MS = 34;
  const SOFT_DROP_MS = 38;

  // Neon arcade palette per tetromino
  const PIECE_STYLES = {
    I: { fill: '#06b6d4', light: '#67e8f9', dark: '#0e7490', glow: 'rgba(6, 182, 212, 0.7)' },
    O: { fill: '#eab308', light: '#fef08a', dark: '#a16207', glow: 'rgba(234, 179, 8, 0.7)' },
    T: { fill: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', glow: 'rgba(168, 85, 247, 0.75)' },
    S: { fill: '#22c55e', light: '#86efac', dark: '#15803d', glow: 'rgba(34, 197, 94, 0.7)' },
    Z: { fill: '#f43f5e', light: '#fda4af', dark: '#be123c', glow: 'rgba(244, 63, 94, 0.75)' },
    J: { fill: '#3b82f6', light: '#93c5fd', dark: '#1d4ed8', glow: 'rgba(59, 130, 246, 0.75)' },
    L: { fill: '#f97316', light: '#fdba74', dark: '#c2410c', glow: 'rgba(249, 115, 22, 0.75)' }
  };

  // Base shapes (spawn orientation 0)
  const SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    O: [
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  };

  // SRS Wall Kick tables (y-down coordinate system: positive dy moves down)
  const JLSTZ_KICKS = {
    '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };

  const I_KICKS = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };

  // DOM Elements
  const boardStage = document.querySelector('.board-stage');
  const boardFrame = document.getElementById('board-frame');
  const gameCanvas = document.getElementById('game-canvas');
  const holdCanvas = document.getElementById('hold-canvas');
  const nextCanvas = document.getElementById('next-canvas');
  const ctx = gameCanvas.getContext('2d');
  const holdCtx = holdCanvas.getContext('2d');
  const nextCtx = nextCanvas.getContext('2d');

  const calloutLayer = document.getElementById('callout-layer');
  const overlayEl = document.getElementById('game-overlay');
  const overlayLogo = document.getElementById('overlay-logo');
  const overlayBadge = document.getElementById('overlay-badge');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayStats = document.getElementById('overlay-stats');
  const finalScoreEl = document.getElementById('final-score');
  const finalLinesEl = document.getElementById('final-lines');
  const finalLevelEl = document.getElementById('final-level');
  const btnPrimary = document.getElementById('btn-primary-action');

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLevelEl = document.getElementById('stat-level');
  const statLinesEl = document.getElementById('stat-lines');

  const btnPause = document.getElementById('btn-pause');
  const btnSound = document.getElementById('btn-sound');
  const soundSlider = document.getElementById('sound-slider');
  const gamepadPill = document.getElementById('gamepad-pill');
  const controlsGamepadIcon = document.getElementById('controls-gamepad-icon');
  const gamepadShortcutsEl = document.getElementById('gamepad-shortcuts');
  const holdTapZone = document.getElementById('hold-tap-zone');

  // Layout & Canvas sizing
  let cellSize = 28;
  let dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  // Game State
  const STATE = {
    IDLE: 'idle',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAMEOVER: 'gameover'
  };

  let gameState = STATE.IDLE;
  let board = createEmptyBoard();
  let bag = [];
  let nextQueue = [];
  let holdType = null;
  let holdUsed = false;
  let activePiece = null;

  let score = 0;
  let bestScore = loadBestScore();
  let level = 1;
  let lines = 0;
  let combo = -1;
  let backToBack = false;

  // Timing & physics
  let lastTime = 0;
  let gravityAccum = 0;
  let lockTimer = 0;
  let lockResets = 0;
  let isGrounded = false;
  let lastMoveWasRotation = false;
  let lastKickIndex = 0;

  // Visual Animation Pools
  let clearingRows = []; // indices in board
  let clearAnimTimer = 0;
  let particles = [];
  let dropTrails = [];
  let lockFlashes = []; // { x, y, color, age, duration }
  let boardImpulseY = 0;
  let boardShakeX = 0;
  let visualOffsetX = 0;
  let visualOffsetY = 0;

  // Input Repeat State (Keyboard + Touch Buttons)
  const repeatActions = {
    left: { active: false, das: 0, arr: 0 },
    right: { active: false, das: 0, arr: 0 },
    down: { active: false, timer: 0 }
  };

  function createEmptyBoard() {
    return Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
  }

  function loadBestScore() {
    try {
      return parseInt(localStorage.getItem('tetrix_best') || '0', 10) || 0;
    } catch (_) {
      return 0;
    }
  }

  function saveBestScore(val) {
    try {
      localStorage.setItem('tetrix_best', String(val));
    } catch (_) {
      // Ignore storage errors
    }
    if (window.ArcadeCloud && typeof window.ArcadeCloud.pushBest === 'function') {
      window.ArcadeCloud.pushBest('tetrix_best', val);
    }
  }

  function haptic(ms) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch (_) {
        // Ignore
      }
    }
  }

  function rumbleGamepad(durationMs = 80, weak = 0.25, strong = 0.45) {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (const gp of pads) {
      if (!gp || !gp.connected || !gp.vibrationActuator) continue;
      if (typeof gp.vibrationActuator.playEffect === 'function') {
        gp.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: weak,
          strongMagnitude: strong
        }).catch(() => {});
      }
    }
  }

  function rotateMatrix(matrix, dir) {
    const n = matrix.length;
    const out = Array.from({ length: n }, () => Array(n).fill(0));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (dir > 0) {
          out[c][n - 1 - r] = matrix[r][c];
        } else {
          out[n - 1 - c][r] = matrix[r][c];
        }
      }
    }
    return out;
  }

  function refillBag() {
    const types = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    bag.push(...types);
  }

  function pullFromQueue() {
    while (nextQueue.length < 5) {
      if (bag.length === 0) refillBag();
      nextQueue.push(bag.shift());
    }
    const nextType = nextQueue.shift();
    while (nextQueue.length < 4) {
      if (bag.length === 0) refillBag();
      nextQueue.push(bag.shift());
    }
    return nextType;
  }

  function createPiece(type) {
    const matrix = SHAPES[type].map((row) => row.slice());
    const x = Math.floor((COLS - matrix[0].length) / 2);
    const y = type === 'I' ? BUFFER_ROWS - 2 : BUFFER_ROWS - 2;
    return { type, matrix, x, y, rot: 0 };
  }

  function collides(matrix, px, py) {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const bx = px + c;
        const by = py + r;
        if (bx < 0 || bx >= COLS || by >= TOTAL_ROWS) return true;
        if (by >= 0 && board[by][bx] !== null) return true;
      }
    }
    return false;
  }

  function getGhostY() {
    if (!activePiece) return 0;
    let gy = activePiece.y;
    while (!collides(activePiece.matrix, activePiece.x, gy + 1)) {
      gy++;
    }
    return gy;
  }

  function gravityIntervalMs() {
    // Classic-to-modern speed curve
    const sec = Math.pow(0.8 - (level - 1) * 0.007, level - 1);
    return Math.max(45, sec * 1000);
  }

  // Spawn next tetromino
  function spawnPiece(forcedType = null) {
    const type = forcedType || pullFromQueue();
    activePiece = createPiece(type);

    // If immediately colliding at spawn, try nudging up 1 row once
    if (collides(activePiece.matrix, activePiece.x, activePiece.y)) {
      activePiece.y -= 1;
      if (collides(activePiece.matrix, activePiece.x, activePiece.y)) {
        activePiece = null;
        triggerGameOver();
        return false;
      }
    }

    gravityAccum = 0;
    lockTimer = 0;
    lockResets = 0;
    isGrounded = false;
    lastMoveWasRotation = false;
    lastKickIndex = 0;
    visualOffsetX = 0;
    visualOffsetY = 0;
    drawSidePreviews();
    return true;
  }

  function resetGame() {
    board = createEmptyBoard();
    bag = [];
    nextQueue = [];
    holdType = null;
    holdUsed = false;
    score = 0;
    level = 1;
    lines = 0;
    combo = -1;
    backToBack = false;
    clearingRows = [];
    clearAnimTimer = 0;
    particles = [];
    dropTrails = [];
    lockFlashes = [];
    boardImpulseY = 0;
    boardShakeX = 0;
    calloutLayer.innerHTML = '';

    for (let i = 0; i < 4; i++) {
      if (bag.length === 0) refillBag();
      nextQueue.push(bag.shift());
    }

    updateStatsUI(false);
    spawnPiece();
    setGameState(STATE.PLAYING);
    window.soundFX.start();
  }

  function setGameState(nextState) {
    gameState = nextState;
    updateOverlay();
    updatePauseIcon();
  }

  function updateOverlay() {
    if (gameState === STATE.PLAYING) {
      overlayEl.classList.add('hidden-fade');
      return;
    }

    overlayEl.classList.remove('hidden-fade');
    overlayBadge.classList.remove('gameover');
    overlayStats.classList.add('hidden');
    if (overlayLogo) overlayLogo.classList.toggle('hidden', gameState !== STATE.IDLE);

    if (gameState === STATE.IDLE) {
      overlayBadge.textContent = 'READY';
      overlayTitle.textContent = 'TETRIX';
      overlaySubtitle.textContent = 'Stack blocks, clear lines, trigger combos & T-spins.';
      btnPrimary.textContent = 'START GAME';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'PAUSED';
      overlaySubtitle.textContent = 'Take a breather. Your board is waiting.';
      btnPrimary.textContent = 'RESUME';
    } else if (gameState === STATE.GAMEOVER) {
      overlayBadge.textContent = 'GAME OVER';
      overlayBadge.classList.add('gameover');
      overlayTitle.textContent = 'TOP OUT';
      overlaySubtitle.textContent = score >= bestScore && score > 0
        ? 'New Personal Best!'
        : 'Great run! Ready for another round?';
      finalScoreEl.textContent = score.toLocaleString();
      finalLinesEl.textContent = String(lines);
      finalLevelEl.textContent = String(level);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'PLAY AGAIN';
    }
  }

  function updatePauseIcon() {
    const pauseSvg = btnPause.querySelector('.icon-pause');
    const playSvg = btnPause.querySelector('.icon-play');
    if (gameState === STATE.PAUSED) {
      pauseSvg.classList.add('hidden');
      playSvg.classList.remove('hidden');
    } else {
      pauseSvg.classList.remove('hidden');
      playSvg.classList.add('hidden');
    }
  }

  function updateSoundIcon() {
    const onSvg = btnSound.querySelector('.icon-sound-on');
    const offSvg = btnSound.querySelector('.icon-sound-off');
    const isAudible = window.soundFX.enabled && window.soundFX.volume > 0;
    if (isAudible) {
      onSvg.classList.remove('hidden');
      offSvg.classList.add('hidden');
    } else {
      onSvg.classList.add('hidden');
      offSvg.classList.remove('hidden');
    }
    if (soundSlider) {
      const pct = isAudible ? Math.round(window.soundFX.volume * 100) : 0;
      soundSlider.value = String(pct);
      soundSlider.style.setProperty('--vol', `${pct}%`);
    }
  }

  function bumpStat(el) {
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 200);
  }

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLevelEl.textContent = String(level);
    statLinesEl.textContent = String(lines);
    if (animate) bumpStat(statScoreEl);
  }

  function addScore(points) {
    if (points <= 0) return;
    score += points;
    if (score > bestScore) {
      bestScore = score;
      saveBestScore(bestScore);
    }
    updateStatsUI(true);
  }

  function spawnCallout(text, color = '#38bdf8', yPercent = 42, isSub = false) {
    const el = document.createElement('div');
    el.className = 'callout-msg' + (isSub ? ' sub' : '');
    el.textContent = text;
    el.style.color = color;
    el.style.top = `${Math.max(12, Math.min(82, yPercent))}%`;
    calloutLayer.appendChild(el);
    setTimeout(() => el.remove(), 980);
  }

  // Movement & Rotation Actions
  function moveHorizontal(dx) {
    if (gameState !== STATE.PLAYING || !activePiece || clearingRows.length > 0) return false;
    if (!collides(activePiece.matrix, activePiece.x + dx, activePiece.y)) {
      activePiece.x += dx;
      visualOffsetX -= dx; // smooth interpolation from previous cell
      lastMoveWasRotation = false;
      refreshGroundedState(true);
      window.soundFX.move();
      return true;
    }
    return false;
  }

  function rotatePiece(dir) {
    if (gameState !== STATE.PLAYING || !activePiece || clearingRows.length > 0) return false;
    if (activePiece.type === 'O') {
      // O doesn't change shape, still give soft feedback
      window.soundFX.rotate();
      return true;
    }

    const oldRot = activePiece.rot;
    const newRot = (oldRot + (dir > 0 ? 1 : 3)) % 4;
    const rotated = rotateMatrix(activePiece.matrix, dir);
    const kickKey = `${oldRot}>${newRot}`;
    const kicks = activePiece.type === 'I' ? I_KICKS[kickKey] : JLSTZ_KICKS[kickKey];

    for (let i = 0; i < kicks.length; i++) {
      const [kx, ky] = kicks[i];
      if (!collides(rotated, activePiece.x + kx, activePiece.y + ky)) {
        activePiece.matrix = rotated;
        activePiece.x += kx;
        activePiece.y += ky;
        activePiece.rot = newRot;
        visualOffsetX -= kx;
        visualOffsetY -= ky;
        lastMoveWasRotation = true;
        lastKickIndex = i;
        refreshGroundedState(true);
        window.soundFX.rotate();
        haptic(6);
        return true;
      }
    }
    return false;
  }

  function softDropStep(fromPlayer = true) {
    if (gameState !== STATE.PLAYING || !activePiece || clearingRows.length > 0) return false;
    if (!collides(activePiece.matrix, activePiece.x, activePiece.y + 1)) {
      activePiece.y += 1;
      visualOffsetY -= 1;
      lastMoveWasRotation = false;
      gravityAccum = 0;
      if (fromPlayer) {
        addScore(1);
        window.soundFX.softDrop();
      }
      refreshGroundedState(false);
      return true;
    }
    isGrounded = true;
    return false;
  }

  function hardDrop() {
    if (gameState !== STATE.PLAYING || !activePiece || clearingRows.length > 0) return;
    const startY = activePiece.y;
    const endY = getGhostY();
    const dist = Math.max(0, endY - startY);

    if (dist > 0) {
      // Create vertical light trail per column of active piece
      const style = PIECE_STYLES[activePiece.type];
      for (let c = 0; c < activePiece.matrix[0].length; c++) {
        let topCell = -1;
        let bottomCell = -1;
        for (let r = 0; r < activePiece.matrix.length; r++) {
          if (activePiece.matrix[r][c]) {
            if (topCell === -1) topCell = r;
            bottomCell = r;
          }
        }
        if (topCell !== -1) {
          dropTrails.push({
            col: activePiece.x + c,
            yStart: Math.max(BUFFER_ROWS, startY + topCell),
            yEnd: endY + bottomCell + 1,
            color: style.light,
            age: 0,
            duration: 240
          });
        }
      }
    }

    activePiece.y = endY;
    visualOffsetX = 0;
    visualOffsetY = 0;
    if (dist > 0) {
      addScore(dist * 2);
      lastMoveWasRotation = false;
    }

    boardImpulseY = Math.min(8, 3 + dist * 0.35);
    window.soundFX.hardDrop();
    haptic(16);
    rumbleGamepad(65, 0.2, 0.4);
    lockActivePiece(true);
  }

  function holdPiece() {
    if (gameState !== STATE.PLAYING || !activePiece || holdUsed || clearingRows.length > 0) return;
    const currentType = activePiece.type;
    holdUsed = true;
    window.soundFX.hold();
    haptic(10);

    if (holdType === null) {
      holdType = currentType;
      spawnPiece();
    } else {
      const swapType = holdType;
      holdType = currentType;
      spawnPiece(swapType);
    }
    drawSidePreviews();
  }

  function refreshGroundedState(resetLockIfMoved) {
    if (!activePiece) return;
    const onGround = collides(activePiece.matrix, activePiece.x, activePiece.y + 1);
    if (onGround) {
      isGrounded = true;
      if (resetLockIfMoved && lockResets < MAX_LOCK_RESETS) {
        lockTimer = 0;
        lockResets++;
      }
    } else {
      isGrounded = false;
      lockTimer = 0;
    }
  }

  function detectTSpin() {
    if (!activePiece || activePiece.type !== 'T' || !lastMoveWasRotation) {
      return { isTSpin: false, isMini: false };
    }
    const cx = activePiece.x + 1;
    const cy = activePiece.y + 1;
    const corners = [
      [cx - 1, cy - 1],
      [cx + 1, cy - 1],
      [cx + 1, cy + 1],
      [cx - 1, cy + 1]
    ];

    const isOccupied = (x, y) => {
      if (x < 0 || x >= COLS || y >= TOTAL_ROWS) return true;
      if (y < 0) return false;
      return board[y][x] !== null;
    };

    const filled = corners.map(([x, y]) => isOccupied(x, y));
    const count = filled.filter(Boolean).length;
    if (count < 3) return { isTSpin: false, isMini: false };

    // Front corners depend on T rotation
    const frontIndices = {
      0: [0, 1],
      1: [1, 2],
      2: [2, 3],
      3: [3, 0]
    }[activePiece.rot];

    const frontCount = (filled[frontIndices[0]] ? 1 : 0) + (filled[frontIndices[1]] ? 1 : 0);
    const isMini = frontCount < 2 && lastKickIndex !== 4;
    return { isTSpin: true, isMini };
  }

  function spawnLockParticles(x, y, color, count = 4) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x: (x + 0.5) * cellSize + (Math.random() - 0.5) * cellSize * 0.7,
        y: (y - BUFFER_ROWS + 0.5) * cellSize + (Math.random() - 0.5) * cellSize * 0.5,
        vx: (Math.random() - 0.5) * 90,
        vy: -30 - Math.random() * 80,
        size: 2 + Math.random() * 3,
        color,
        age: 0,
        duration: 280 + Math.random() * 180,
        gravity: 260
      });
    }
  }

  function lockActivePiece(fromHardDrop = false) {
    if (!activePiece) return;

    const tSpin = detectTSpin();
    const style = PIECE_STYLES[activePiece.type];
    let lockedVisibleCells = 0;

    for (let r = 0; r < activePiece.matrix.length; r++) {
      for (let c = 0; c < activePiece.matrix[r].length; c++) {
        if (!activePiece.matrix[r][c]) continue;
        const bx = activePiece.x + c;
        const by = activePiece.y + r;
        if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < COLS) {
          board[by][bx] = activePiece.type;
          if (by >= BUFFER_ROWS) {
            lockedVisibleCells++;
            lockFlashes.push({
              x: bx,
              y: by,
              color: style.light,
              age: 0,
              duration: 190
            });
            if (fromHardDrop) {
              spawnLockParticles(bx, by, style.light, 3);
            }
          }
        }
      }
    }

    if (!fromHardDrop) {
      window.soundFX.lock();
    }

    activePiece = null;
    holdUsed = false;

    // Top-out check: if every cell locked completely above visible board
    if (lockedVisibleCells === 0) {
      triggerGameOver();
      return;
    }

    // Check full lines
    const fullRows = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (board[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      clearingRows = fullRows;
      clearAnimTimer = CLEAR_ANIM_MS;
      scoreLineClear(fullRows, tSpin);
      spawnRowClearParticles(fullRows);
    } else {
      combo = -1;
      if (tSpin.isTSpin) {
        const pts = (tSpin.isMini ? 100 : 400) * level;
        addScore(pts);
        spawnCallout(tSpin.isMini ? 'T-SPIN MINI' : 'T-SPIN', '#d8b4fe', 42);
      }
      spawnPiece();
    }
  }

  function spawnRowClearParticles(rows) {
    rows.forEach((row) => {
      for (let c = 0; c < COLS; c++) {
        const type = board[row][c];
        const color = type ? PIECE_STYLES[type].light : '#ffffff';
        for (let k = 0; k < 4; k++) {
          particles.push({
            x: (c + 0.5) * cellSize + (Math.random() - 0.5) * cellSize * 0.6,
            y: (row - BUFFER_ROWS + 0.5) * cellSize + (Math.random() - 0.5) * cellSize * 0.6,
            vx: (Math.random() - 0.5) * 240,
            vy: (Math.random() - 0.75) * 210,
            size: 2.5 + Math.random() * 4,
            color,
            age: 0,
            duration: 380 + Math.random() * 240,
            gravity: 340
          });
        }
      }
    });
  }

  function scoreLineClear(fullRows, tSpin) {
    const count = fullRows.length;
    const avgRow = fullRows.reduce((a, b) => a + b, 0) / count;
    const yPct = ((avgRow - BUFFER_ROWS + 0.5) / VISIBLE_ROWS) * 100;

    let base = 0;
    let label = '';
    let color = '#38bdf8';
    const isDifficult = count === 4 || tSpin.isTSpin;

    if (tSpin.isTSpin) {
      if (tSpin.isMini) {
        base = count === 1 ? 200 : 400;
        label = count === 1 ? 'T-SPIN MINI SINGLE' : 'T-SPIN MINI DOUBLE';
      } else {
        base = [0, 800, 1200, 1600][count] || 1600;
        label = ['', 'T-SPIN SINGLE', 'T-SPIN DOUBLE', 'T-SPIN TRIPLE'][count];
      }
      color = '#d8b4fe';
    } else {
      base = [0, 100, 300, 500, 800][count] || 800;
      label = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!'][count];
      color = count === 4 ? '#fbbf24' : count === 3 ? '#c084fc' : '#38bdf8';
    }

    let pts = base * level;
    if (isDifficult && backToBack) {
      pts = Math.round(pts * 1.5);
      spawnCallout('BACK-TO-BACK!', '#f472b6', Math.max(15, yPct - 9), true);
    }
    backToBack = isDifficult;

    combo += 1;
    if (combo > 0) {
      pts += 50 * combo * level;
      spawnCallout(`COMBO x${combo}`, '#4ade80', Math.min(82, yPct + 9), true);
    }

    if (count >= 2 || tSpin.isTSpin) {
      spawnCallout(`${label} +${pts}`, color, yPct);
    } else {
      spawnCallout(`+${pts}`, '#93c5fd', yPct, true);
    }

    if (count === 4 || tSpin.isTSpin) {
      boardShakeX = 5;
      haptic([18, 25, 24]);
      rumbleGamepad(160, 0.65, 0.85);
    } else {
      haptic(12);
      rumbleGamepad(90, 0.3, 0.45);
    }

    lines += count;
    const newLevel = Math.floor(lines / 10) + 1;
    if (newLevel > level) {
      level = newLevel;
      bumpStat(statLevelEl);
      boardFrame.classList.add('level-flash');
      setTimeout(() => boardFrame.classList.remove('level-flash'), 450);
      spawnCallout(`LEVEL ${level}!`, '#fbbf24', 24);
      window.soundFX.levelUp();
    } else {
      window.soundFX.lineClear(count, isDifficult);
    }

    bumpStat(statLinesEl);
    addScore(pts);
  }

  function finishLineClear() {
    // Remove full rows from highest index to lowest, or rebuild cleanly
    const clearSet = new Set(clearingRows);
    const remaining = board.filter((_, idx) => !clearSet.has(idx));
    while (remaining.length < TOTAL_ROWS) {
      remaining.unshift(Array(COLS).fill(null));
    }
    board = remaining;
    clearingRows = [];
    spawnPiece();
  }

  function triggerGameOver() {
    window.soundFX.gameOver();
    haptic([40, 30, 60]);
    setGameState(STATE.GAMEOVER);
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      setGameState(STATE.PAUSED);
    } else if (gameState === STATE.PAUSED) {
      lastTime = performance.now();
      setGameState(STATE.PLAYING);
    }
  }

  // Rendering Helpers
  function drawBevelBlock(targetCtx, px, py, size, style, alpha = 1, flashAmount = 0) {
    const pad = Math.max(1, Math.floor(size * 0.06));
    const x = px + pad;
    const y = py + pad;
    const s = size - pad * 2;
    const r = Math.max(2, Math.floor(s * 0.18));

    targetCtx.save();
    targetCtx.globalAlpha = alpha;

    // Rounded block base
    targetCtx.beginPath();
    targetCtx.roundRect(x, y, s, s, r);
    targetCtx.fillStyle = style.fill;
    targetCtx.fill();

    // Inner specular top-left highlight
    const grad = targetCtx.createLinearGradient(x, y, x, y + s);
    grad.addColorStop(0, 'rgba(255,255,255,0.34)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    targetCtx.fillStyle = grad;
    targetCtx.fill();

    // Crisp rim highlight
    targetCtx.strokeStyle = style.light;
    targetCtx.lineWidth = Math.max(1, size * 0.05);
    targetCtx.globalAlpha = alpha * 0.65;
    targetCtx.stroke();

    // Inner glass core
    const innerPad = Math.max(2, Math.floor(s * 0.22));
    if (s > innerPad * 2 + 2) {
      targetCtx.globalAlpha = alpha * 0.22;
      targetCtx.fillStyle = '#ffffff';
      targetCtx.beginPath();
      targetCtx.roundRect(x + innerPad, y + innerPad, s - innerPad * 2, s - innerPad * 2, Math.max(1, r * 0.5));
      targetCtx.fill();
    }

    // Lock flash overlay
    if (flashAmount > 0) {
      targetCtx.globalAlpha = flashAmount * 0.85;
      targetCtx.fillStyle = '#ffffff';
      targetCtx.beginPath();
      targetCtx.roundRect(x, y, s, s, r);
      targetCtx.fill();
    }

    targetCtx.restore();
  }

  function drawGhostPiece() {
    if (!activePiece) return;
    const gy = getGhostY();
    if (gy === activePiece.y) return;
    const style = PIECE_STYLES[activePiece.type];

    ctx.save();
    for (let r = 0; r < activePiece.matrix.length; r++) {
      for (let c = 0; c < activePiece.matrix[r].length; c++) {
        if (!activePiece.matrix[r][c]) continue;
        const visRow = gy + r - BUFFER_ROWS;
        if (visRow < 0) continue;
        const px = (activePiece.x + c) * cellSize;
        const py = visRow * cellSize;
        const pad = Math.max(1, Math.floor(cellSize * 0.08));
        const s = cellSize - pad * 2;
        const rad = Math.max(2, Math.floor(s * 0.18));

        ctx.beginPath();
        ctx.roundRect(px + pad, py + pad, s, s, rad);
        ctx.fillStyle = style.fill;
        ctx.globalAlpha = 0.14;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = style.light;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function renderBoard() {
    const boardW = COLS * cellSize;
    const boardH = VISIBLE_ROWS * cellSize;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Clear background
    ctx.fillStyle = '#080c17';
    ctx.fillRect(0, 0, boardW, boardH);

    // Subtle board grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      const x = c * cellSize + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, boardH);
    }
    for (let r = 1; r < VISIBLE_ROWS; r++) {
      const y = r * cellSize + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(boardW, y);
    }
    ctx.stroke();

    // Danger zone indicator if stack reaches top 4 rows
    let danger = false;
    for (let r = BUFFER_ROWS; r < BUFFER_ROWS + 4; r++) {
      if (board[r].some((c) => c !== null)) {
        danger = true;
        break;
      }
    }
    if (danger) {
      const dangerGrad = ctx.createLinearGradient(0, 0, 0, cellSize * 4);
      dangerGrad.addColorStop(0, 'rgba(244, 63, 94, 0.18)');
      dangerGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = dangerGrad;
      ctx.fillRect(0, 0, boardW, cellSize * 4);
    }

    // Hard drop motion trails
    for (const trail of dropTrails) {
      const progress = trail.age / trail.duration;
      const alpha = (1 - progress) * 0.28;
      const x = trail.col * cellSize + cellSize * 0.18;
      const w = cellSize * 0.64;
      const y1 = (trail.yStart - BUFFER_ROWS) * cellSize;
      const y2 = (trail.yEnd - BUFFER_ROWS) * cellSize;
      const grad = ctx.createLinearGradient(0, y1, 0, y2);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, trail.color);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.fillRect(x, y1, w, Math.max(0, y2 - y1));
      ctx.restore();
    }

    // Build quick lookup for lock flashes
    const flashMap = new Map();
    for (const f of lockFlashes) {
      flashMap.set(`${f.x},${f.y}`, 1 - f.age / f.duration);
    }

    const clearSet = new Set(clearingRows);
    const clearProgress = clearingRows.length > 0 ? 1 - clearAnimTimer / CLEAR_ANIM_MS : 0;

    // Locked board cells
    for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
      const isClearing = clearSet.has(r);
      const visRow = r - BUFFER_ROWS;
      for (let c = 0; c < COLS; c++) {
        const type = board[r][c];
        if (!type) continue;
        const style = PIECE_STYLES[type];
        if (isClearing) {
          // Shrink + bright flash before disappearing
          const scale = Math.max(0.05, 1 - clearProgress * 0.75);
          const s = cellSize * scale;
          const offset = (cellSize - s) * 0.5;
          drawBevelBlock(
            ctx,
            c * cellSize + offset,
            visRow * cellSize + offset,
            s,
            style,
            1 - clearProgress * 0.65,
            Math.sin(clearProgress * Math.PI)
          );
        } else {
          const flash = flashMap.get(`${c},${r}`) || 0;
          drawBevelBlock(ctx, c * cellSize, visRow * cellSize, cellSize, style, 1, flash);
        }
      }

      // Laser sweep bar on clearing row
      if (isClearing) {
        const py = visRow * cellSize;
        const sweepX = clearProgress * boardW;
        const barGrad = ctx.createLinearGradient(0, py, boardW, py);
        barGrad.addColorStop(0, 'rgba(255,255,255,0)');
        barGrad.addColorStop(Math.min(1, Math.max(0, clearProgress)), 'rgba(255,255,255,0.92)');
        barGrad.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.save();
        ctx.fillStyle = barGrad;
        ctx.globalAlpha = Math.sin(clearProgress * Math.PI);
        ctx.fillRect(0, py + cellSize * 0.15, boardW, cellSize * 0.7);

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = (1 - clearProgress) * 0.85;
        ctx.fillRect(Math.max(0, sweepX - 18), py, 36, cellSize);
        ctx.restore();
      }
    }

    // Ghost & Active Piece
    if (activePiece && clearingRows.length === 0) {
      drawGhostPiece();

      const style = PIECE_STYLES[activePiece.type];
      // Subtle lock-delay pulse when grounded
      const lockPulse = isGrounded ? 0.18 + 0.16 * Math.sin(lockTimer * 0.025) : 0;

      for (let r = 0; r < activePiece.matrix.length; r++) {
        for (let c = 0; c < activePiece.matrix[r].length; c++) {
          if (!activePiece.matrix[r][c]) continue;
          const drawRow = activePiece.y + visualOffsetY + r - BUFFER_ROWS;
          if (drawRow <= -1) continue;
          const px = (activePiece.x + visualOffsetX + c) * cellSize;
          const py = drawRow * cellSize;
          drawBevelBlock(ctx, px, py, cellSize, style, 1, lockPulse);
        }
      }
    }

    // Particles
    for (const p of particles) {
      const alpha = Math.max(0, 1 - p.age / p.duration);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawMiniPiece(targetCtx, canvasEl, type, slotIndex = 0, totalSlots = 1) {
    const cssW = canvasEl.clientWidth || parseInt(canvasEl.getAttribute('width'), 10);
    const cssH = canvasEl.clientHeight || parseInt(canvasEl.getAttribute('height'), 10);

    if (!type) return;
    const matrix = SHAPES[type];
    const style = PIECE_STYLES[type];

    // Find tight bounding box of active cells
    let minR = 9, maxR = -1, minC = 9, maxC = -1;
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (matrix[r][c]) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }

    const cols = maxC - minC + 1;
    const rows = maxR - minR + 1;
    const slotH = cssH / totalSlots;
    const miniSize = Math.floor(Math.min((cssW - 10) / 4.2, (slotH - 8) / 2.6));
    const startX = (cssW - cols * miniSize) / 2;
    const startY = slotIndex * slotH + (slotH - rows * miniSize) / 2;

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!matrix[r][c]) continue;
        drawBevelBlock(
          targetCtx,
          startX + (c - minC) * miniSize,
          startY + (r - minR) * miniSize,
          miniSize,
          style,
          holdUsed && canvasEl === holdCanvas ? 0.42 : 1,
          0
        );
      }
    }
  }

  function drawSidePreviews() {
    // Hold preview
    const hW = holdCanvas.clientWidth || 96;
    const hH = holdCanvas.clientHeight || 64;
    holdCtx.save();
    holdCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    holdCtx.clearRect(0, 0, hW, hH);
    if (holdType) {
      drawMiniPiece(holdCtx, holdCanvas, holdType, 0, 1);
    }
    holdCtx.restore();

    // Next preview (1 piece on compact mobile portrait, 3 pieces on larger screens)
    const nW = nextCanvas.clientWidth || 96;
    const nH = nextCanvas.clientHeight || 220;
    const slots = nH < 90 ? 1 : 3;
    nextCtx.save();
    nextCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    nextCtx.clearRect(0, 0, nW, nH);
    for (let i = 0; i < slots; i++) {
      if (nextQueue[i]) {
        drawMiniPiece(nextCtx, nextCanvas, nextQueue[i], i, slots);
      }
    }
    nextCtx.restore();
  }

  // Responsive HiDPI Resize
  function resizeAll() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const stageW = boardStage.clientWidth;
    const stageH = boardStage.clientHeight;
    if (stageW <= 0 || stageH <= 0) return;

    const maxCellW = Math.floor((stageW - 18) / COLS);
    const maxCellH = Math.floor((stageH - 18) / VISIBLE_ROWS);
    cellSize = Math.max(12, Math.min(36, Math.min(maxCellW, maxCellH)));

    const boardW = COLS * cellSize;
    const boardH = VISIBLE_ROWS * cellSize;
    gameCanvas.style.width = `${boardW}px`;
    gameCanvas.style.height = `${boardH}px`;
    gameCanvas.width = Math.round(boardW * dpr);
    gameCanvas.height = Math.round(boardH * dpr);

    // Sync side preview canvases to their CSS display sizes
    [holdCanvas, nextCanvas].forEach((cvs) => {
      const w = cvs.clientWidth || parseInt(cvs.getAttribute('width'), 10);
      const h = cvs.clientHeight || parseInt(cvs.getAttribute('height'), 10);
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
    });

    drawSidePreviews();
    renderBoard();
  }

  // Main Animation & Simulation Loop
  function tick(now) {
    const dt = Math.min(50, Math.max(0, now - lastTime));
    lastTime = now;

    pollGamepads();

    if (gameState === STATE.PLAYING) {
      updateSimulation(dt);
    }
    updateVisualEffects(dt);
    renderBoard();

    requestAnimationFrame(tick);
  }

  function updateSimulation(dt) {
    // Handle line clear animation pause
    if (clearingRows.length > 0) {
      clearAnimTimer -= dt;
      if (clearAnimTimer <= 0) {
        finishLineClear();
      }
      return;
    }

    // Handle DAS / ARR for held Left/Right/Down inputs
    handleHeldDirectional('left', -1, dt);
    handleHeldDirectional('right', 1, dt);

    if (repeatActions.down.active) {
      repeatActions.down.timer += dt;
      while (repeatActions.down.timer >= SOFT_DROP_MS) {
        repeatActions.down.timer -= SOFT_DROP_MS;
        softDropStep(true);
      }
    }

    if (!activePiece) return;

    // Gravity
    const gInterval = gravityIntervalMs();
    gravityAccum += dt;
    while (gravityAccum >= gInterval) {
      gravityAccum -= gInterval;
      if (!collides(activePiece.matrix, activePiece.x, activePiece.y + 1)) {
        activePiece.y += 1;
        visualOffsetY -= 1;
        lastMoveWasRotation = false;
        refreshGroundedState(false);
      } else {
        isGrounded = true;
        break;
      }
    }

    // Lock delay when resting on stack/floor
    if (isGrounded) {
      lockTimer += dt;
      if (lockTimer >= LOCK_DELAY_MS) {
        lockActivePiece(false);
      }
    }
  }

  function handleHeldDirectional(key, dx, dt) {
    const state = repeatActions[key];
    if (!state.active) return;
    if (state.das < DAS_MS) {
      state.das += dt;
      return;
    }
    state.arr += dt;
    while (state.arr >= ARR_MS) {
      state.arr -= ARR_MS;
      moveHorizontal(dx);
    }
  }

  function updateVisualEffects(dt) {
    const dtSec = dt / 1000;

    // Smooth visual piece glide
    const glide = Math.min(1, dt * 0.032);
    visualOffsetX *= 1 - glide;
    visualOffsetY *= 1 - glide;
    if (Math.abs(visualOffsetX) < 0.01) visualOffsetX = 0;
    if (Math.abs(visualOffsetY) < 0.01) visualOffsetY = 0;

    // Board impact bounce & shake
    if (boardImpulseY > 0.05 || Math.abs(boardShakeX) > 0.05) {
      boardImpulseY *= Math.pow(0.001, dtSec);
      boardShakeX *= Math.pow(0.0005, dtSec);
      const sx = (Math.random() - 0.5) * 2 * boardShakeX;
      boardFrame.style.transform = `translate3d(${sx.toFixed(2)}px, ${boardImpulseY.toFixed(2)}px, 0)`;
    } else if (boardFrame.style.transform) {
      boardImpulseY = 0;
      boardShakeX = 0;
      boardFrame.style.transform = '';
    }

    // Drop trails
    for (let i = dropTrails.length - 1; i >= 0; i--) {
      dropTrails[i].age += dt;
      if (dropTrails[i].age >= dropTrails[i].duration) {
        dropTrails.splice(i, 1);
      }
    }

    // Lock flashes
    for (let i = lockFlashes.length - 1; i >= 0; i--) {
      lockFlashes[i].age += dt;
      if (lockFlashes[i].age >= lockFlashes[i].duration) {
        lockFlashes.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.duration) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
    }
  }

  // Keyboard Controls
  function startDirectional(dir) {
    const opp = dir === 'left' ? 'right' : 'left';
    repeatActions[opp].active = false;
    repeatActions[dir].active = true;
    repeatActions[dir].das = 0;
    repeatActions[dir].arr = 0;
    moveHorizontal(dir === 'left' ? -1 : 1);
  }

  function stopDirectional(dir) {
    repeatActions[dir].active = false;
    repeatActions[dir].das = 0;
    repeatActions[dir].arr = 0;
  }

  function clearAllRepeats() {
    stopDirectional('left');
    stopDirectional('right');
    repeatActions.down.active = false;
    repeatActions.down.timer = 0;
    gpDirState.left = false;
    gpDirState.right = false;
    gpDirState.down = false;
  }

  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    window.soundFX.unlock();

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    if (e.code === 'Enter' && gameState !== STATE.PLAYING) {
      e.preventDefault();
      if (gameState === STATE.PAUSED) togglePause();
      else resetGame();
      return;
    }

    if (gameState !== STATE.PLAYING) return;

    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        startDirectional('left');
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        startDirectional('right');
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        repeatActions.down.active = true;
        repeatActions.down.timer = 0;
        softDropStep(true);
        break;
      case 'ArrowUp':
      case 'KeyX':
        e.preventDefault();
        rotatePiece(1);
        break;
      case 'KeyZ':
        e.preventDefault();
        rotatePiece(-1);
        break;
      case 'Space':
        e.preventDefault();
        hardDrop();
        break;
      case 'KeyC':
      case 'ShiftLeft':
      case 'ShiftRight':
        e.preventDefault();
        holdPiece();
        break;
    }
  });

  document.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        stopDirectional('left');
        break;
      case 'ArrowRight':
      case 'KeyD':
        stopDirectional('right');
        break;
      case 'ArrowDown':
      case 'KeyS':
        repeatActions.down.active = false;
        repeatActions.down.timer = 0;
        break;
    }
  });

  // On-Screen Touch Arcade Buttons (Multi-touch Pointer Events)
  const touchButtons = document.querySelectorAll('[data-action]');
  touchButtons.forEach((btn) => {
    const action = btn.dataset.action;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      if (btn.setPointerCapture) {
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      }
      btn.classList.add('is-pressed');

      if (gameState !== STATE.PLAYING) return;

      if (action === 'left') startDirectional('left');
      else if (action === 'right') startDirectional('right');
      else if (action === 'down') {
        repeatActions.down.active = true;
        repeatActions.down.timer = 0;
        softDropStep(true);
      } else if (action === 'rotateCW') rotatePiece(1);
      else if (action === 'rotateCCW') rotatePiece(-1);
      else if (action === 'hardDrop') hardDrop();
      else if (action === 'hold') holdPiece();
    });

    const release = () => {
      btn.classList.remove('is-pressed');
      if (action === 'left') stopDirectional('left');
      else if (action === 'right') stopDirectional('right');
      else if (action === 'down') {
        repeatActions.down.active = false;
        repeatActions.down.timer = 0;
      }
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  });

  // Direct Canvas Touch Gestures (Swipe/Drag/Tap on the board itself)
  let gesture = null;

  gameCanvas.addEventListener('pointerdown', (e) => {
    if (gameState !== STATE.PLAYING) return;
    e.preventDefault();
    window.soundFX.unlock();
    if (gameCanvas.setPointerCapture) {
      try { gameCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    gesture = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
      movedHoriz: false,
      movedDown: false,
      hardDropped: false
    };
  });

  gameCanvas.addEventListener('pointermove', (e) => {
    if (!gesture || e.pointerId !== gesture.id || gameState !== STATE.PLAYING) return;
    e.preventDefault();

    const stepX = Math.max(18, cellSize * 0.9);
    const stepY = Math.max(18, cellSize * 0.85);

    const dx = e.clientX - gesture.lastX;
    const dy = e.clientY - gesture.lastY;

    // Horizontal cell-stepped drag
    if (Math.abs(dx) >= stepX) {
      const steps = Math.trunc(dx / stepX);
      const dir = steps > 0 ? 1 : -1;
      for (let i = 0; i < Math.abs(steps); i++) {
        moveHorizontal(dir);
      }
      gesture.lastX += steps * stepX;
      gesture.movedHoriz = true;
    }

    // Vertical downward soft-drop drag
    if (dy >= stepY) {
      const steps = Math.trunc(dy / stepY);
      for (let i = 0; i < steps; i++) {
        softDropStep(true);
      }
      gesture.lastY += steps * stepY;
      gesture.movedDown = true;
    }
  });

  const endGesture = (e) => {
    if (!gesture || e.pointerId !== gesture.id) return;
    const totalDx = e.clientX - gesture.startX;
    const totalDy = e.clientY - gesture.startY;
    const elapsed = performance.now() - gesture.startTime;

    if (gameState === STATE.PLAYING) {
      // Quick downward swipe -> Hard Drop
      if (totalDy > 44 && Math.abs(totalDy) > Math.abs(totalDx) * 1.4 && elapsed < 250) {
        hardDrop();
      } else if (totalDy < -44 && Math.abs(totalDy) > Math.abs(totalDx) * 1.4 && elapsed < 280) {
        // Quick upward swipe -> Hold
        holdPiece();
      } else if (!gesture.movedHoriz && !gesture.movedDown && Math.hypot(totalDx, totalDy) < 12 && elapsed < 240) {
        // Short tap -> Rotate CW
        rotatePiece(1);
      }
    }
    gesture = null;
  };

  gameCanvas.addEventListener('pointerup', endGesture);
  gameCanvas.addEventListener('pointercancel', endGesture);

  // Gamepad API Support (Standard Controller Mapping + Analog Stick + Rumble)
  const prevGamepadButtons = new Map();
  const gpDirState = { left: false, right: false, down: false };
  const GP_DEADZONE = 0.45;

  function setGamepadConnectedUI(connected) {
    if (gamepadPill) gamepadPill.classList.toggle('hidden', !connected);
    if (controlsGamepadIcon) controlsGamepadIcon.classList.toggle('hidden', !connected);
    if (gamepadShortcutsEl) gamepadShortcutsEl.classList.toggle('hidden', !connected);
  }

  function updateGamepadIndicator() {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let anyConnected = false;
    for (const gp of pads) {
      if (gp && gp.connected) {
        anyConnected = true;
        break;
      }
    }
    setGamepadConnectedUI(anyConnected);
  }

  window.addEventListener('gamepadconnected', (e) => {
    updateGamepadIndicator();
    if (e.gamepad) {
      prevGamepadButtons.set(e.gamepad.index, e.gamepad.buttons.map((b) => Boolean(b && b.pressed)));
    }
  });

  window.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad) prevGamepadButtons.delete(e.gamepad.index);
    updateGamepadIndicator();
  });

  function pollGamepads() {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let anyConnected = false;
    let wantLeft = false;
    let wantRight = false;
    let wantDown = false;

    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      anyConnected = true;

      const btns = gp.buttons || [];
      const prev = prevGamepadButtons.get(gp.index) || [];
      const isPressed = (idx) => Boolean(btns[idx] && (btns[idx].pressed || btns[idx].value > 0.5));
      const justPressed = (idx) => isPressed(idx) && !prev[idx];

      // Check if any button was newly pressed to unlock audio
      for (let i = 0; i < btns.length; i++) {
        if (isPressed(i) && !prev[i]) {
          window.soundFX.unlock();
          break;
        }
      }

      // Pause / Start / Resume (Start=9, Back=8, or A=0 when on overlay)
      if (justPressed(9) || justPressed(8)) {
        if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
          togglePause();
        } else {
          resetGame();
        }
      } else if (gameState !== STATE.PLAYING && justPressed(0)) {
        if (gameState === STATE.PAUSED) togglePause();
        else resetGame();
      } else if (gameState === STATE.PLAYING) {
        // Face & shoulder buttons
        if (justPressed(0)) rotatePiece(1);                    // A / Cross -> Rotate CW
        if (justPressed(1) || justPressed(2)) rotatePiece(-1); // B / Circle or X / Square -> Rotate CCW
        if (justPressed(3) || justPressed(12)) hardDrop();     // Y / Triangle or D-Pad Up -> Hard Drop
        if (justPressed(4) || justPressed(5) || justPressed(6) || justPressed(7)) {
          holdPiece();                                         // LB / RB / LT / RT -> Hold
        }

        // Directional (D-Pad 14/15/13 + Left Stick axes 0/1)
        const axX = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
        const axY = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
        if (isPressed(14) || axX < -GP_DEADZONE) wantLeft = true;
        if (isPressed(15) || axX > GP_DEADZONE) wantRight = true;
        if (isPressed(13) || axY > GP_DEADZONE) wantDown = true;
      }

      prevGamepadButtons.set(gp.index, btns.map((b) => Boolean(b && (b.pressed || b.value > 0.5))));
    }

    if (gamepadPill && gamepadPill.classList.contains('hidden') === anyConnected) {
      setGamepadConnectedUI(anyConnected);
    }

    if (gameState !== STATE.PLAYING) {
      wantLeft = false;
      wantRight = false;
      wantDown = false;
    }

    // Apply directional transitions without clobbering keyboard/touch holds
    if (wantLeft && !wantRight) {
      if (!gpDirState.left) {
        gpDirState.left = true;
        if (gpDirState.right) {
          gpDirState.right = false;
          stopDirectional('right');
        }
        startDirectional('left');
      }
    } else if (gpDirState.left) {
      gpDirState.left = false;
      stopDirectional('left');
    }

    if (wantRight && !wantLeft) {
      if (!gpDirState.right) {
        gpDirState.right = true;
        if (gpDirState.left) {
          gpDirState.left = false;
          stopDirectional('left');
        }
        startDirectional('right');
      }
    } else if (gpDirState.right) {
      gpDirState.right = false;
      stopDirectional('right');
    }

    if (wantDown) {
      if (!gpDirState.down) {
        gpDirState.down = true;
        repeatActions.down.active = true;
        repeatActions.down.timer = 0;
        softDropStep(true);
      }
    } else if (gpDirState.down) {
      gpDirState.down = false;
      repeatActions.down.active = false;
      repeatActions.down.timer = 0;
    }
  }

  // UI Button Bindings
  btnPrimary.addEventListener('click', () => {
    window.soundFX.unlock();
    if (gameState === STATE.PAUSED) togglePause();
    else resetGame();
  });

  btnPause.addEventListener('click', () => {
    window.soundFX.unlock();
    if (gameState === STATE.IDLE || gameState === STATE.GAMEOVER) {
      resetGame();
    } else {
      togglePause();
    }
  });

  btnSound.addEventListener('click', () => {
    window.soundFX.setEnabled(!window.soundFX.enabled);
    updateSoundIcon();
    if (window.soundFX.enabled) window.soundFX.rotate();
  });

  if (soundSlider) {
    let lastPreviewTime = 0;
    soundSlider.addEventListener('input', () => {
      const pct = Math.max(0, Math.min(100, Number(soundSlider.value) || 0));
      window.soundFX.setVolume(pct / 100);
      updateSoundIcon();
      const now = performance.now();
      if (pct > 0 && now - lastPreviewTime > 120) {
        lastPreviewTime = now;
        window.soundFX.rotate();
      }
    });
  }

  holdTapZone.addEventListener('click', () => {
    window.soundFX.unlock();
    holdPiece();
  });

  // Auto-pause if tab hidden or window blurs while playing
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && gameState === STATE.PLAYING) {
      clearAllRepeats();
      setGameState(STATE.PAUSED);
    }
  });

  window.addEventListener('blur', () => {
    clearAllRepeats();
  });

  // Resize Handling (observe outer shell and debounce with rAF to prevent ResizeObserver loops)
  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      resizeAll();
    });
  }

  const appShell = document.querySelector('.app-shell');
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(scheduleResize);
    if (appShell) ro.observe(appShell);
    if (boardStage) ro.observe(boardStage);
  }
  window.addEventListener('resize', scheduleResize);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleResize);
  }

  // Initialize
  updateSoundIcon();
  updateStatsUI(false);
  updateOverlay();
  resizeAll();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
