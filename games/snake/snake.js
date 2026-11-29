(() => {
  'use strict';

  const {
    loadBest,
    saveBest,
    haptic,
    rumbleGamepad,
    bumpStat,
    spawnCallout,
    initSoundControls,
    initDprCanvas,
    drawBrickCell,
    createGamepadTracker
  } = window.ArcadeShell;

  const COLS = 18;
  const ROWS = 22;
  const BEST_KEY = 'snake_best';

  const STYLES = {
    head: { fill: '#4ade80', light: '#dcfce7', dark: '#15803d' },
    bodyA: { fill: '#22c55e', light: '#86efac', dark: '#166534' },
    bodyB: { fill: '#10b981', light: '#6ee7b7', dark: '#047857' },
    food: { fill: '#f43f5e', light: '#fda4af', dark: '#9f1239' },
    bonus: { fill: '#eab308', light: '#fef08a', dark: '#a16207' }
  };

  const DIRS = {
    up: { x: 0, y: -1, opp: 'down' },
    down: { x: 0, y: 1, opp: 'up' },
    left: { x: -1, y: 0, opp: 'right' },
    right: { x: 1, y: 0, opp: 'left' }
  };

  const STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', GAMEOVER: 'gameover' };

  const boardStage = document.querySelector('.board-stage');
  const boardFrame = document.getElementById('board-frame');
  const gameCanvas = document.getElementById('game-canvas');
  let ctx = gameCanvas.getContext('2d');

  const calloutLayer = document.getElementById('callout-layer');
  const overlayEl = document.getElementById('game-overlay');
  const overlayLogo = document.getElementById('overlay-logo');
  const overlayBadge = document.getElementById('overlay-badge');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayStats = document.getElementById('overlay-stats');
  const finalScoreEl = document.getElementById('final-score');
  const finalLengthEl = document.getElementById('final-length');
  const finalLevelEl = document.getElementById('final-level');
  const btnPrimary = document.getElementById('btn-primary-action');
  const btnPause = document.getElementById('btn-pause');

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLengthEl = document.getElementById('stat-length');
  const statLevelEl = document.getElementById('stat-level');

  let cellSize = 22;
  let gameState = STATE.IDLE;
  let borderMode = 'walls'; // 'walls' | 'wrap'

  let snake = [];
  let prevSnake = [];
  let dirName = 'right';
  let dirQueue = [];
  let food = null;
  let bonus = null; // { x, y, ttl, maxTtl }
  let applesEaten = 0;
  let score = 0;
  let bestScore = loadBest(BEST_KEY);
  let level = 1;
  let particles = [];

  let stepAccum = 0;
  let lastTime = 0;
  let shakeX = 0;

  initSoundControls(() => window.soundFX.eat(false));
  const gpTracker = createGamepadTracker();

  function stepIntervalMs() {
    return Math.max(62, 165 - (level - 1) * 11);
  }

  function setBorderMode(mode) {
    borderMode = mode === 'wrap' ? 'wrap' : 'walls';
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === borderMode);
    });
  }

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.soundFX.unlock();
      window.soundFX.turn();
      setBorderMode(btn.dataset.mode);
    });
  });

  function spawnEmptyCell() {
    const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
    if (food) occupied.add(`${food.x},${food.y}`);
    if (bonus) occupied.add(`${bonus.x},${bonus.y}`);

    const free = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    if (!free.length) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  function spawnParticles(gx, gy, color, count = 12) {
    const cx = (gx + 0.5) * cellSize;
    const cy = (gy + 0.5) * cellSize;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 60 + Math.random() * 140;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 3 + Math.random() * 4,
        color,
        age: 0,
        life: 0.45 + Math.random() * 0.2
      });
    }
  }

  function initBoardState() {
    const startY = Math.floor(ROWS / 2);
    const startX = Math.floor(COLS / 2) - 1;
    snake = [
      { x: startX, y: startY },
      { x: startX - 1, y: startY },
      { x: startX - 2, y: startY },
      { x: startX - 3, y: startY }
    ];
    prevSnake = snake.map((s) => ({ ...s }));
    dirName = 'right';
    dirQueue = [];
    food = null;
    bonus = null;
    applesEaten = 0;
    score = 0;
    level = 1;
    stepAccum = 0;
    particles = [];
    food = spawnEmptyCell();
    updateStatsUI(false);
  }

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLengthEl.textContent = String(snake.length || 4);
    statLevelEl.textContent = String(level);
    if (animate) bumpStat(statScoreEl);
  }

  function updateOverlay() {
    const pauseIcon = btnPause.querySelector('.icon-pause');
    const playIcon = btnPause.querySelector('.icon-play');
    pauseIcon.classList.toggle('hidden', gameState === STATE.PAUSED);
    playIcon.classList.toggle('hidden', gameState !== STATE.PAUSED);

    if (gameState === STATE.PLAYING) {
      overlayEl.classList.add('hidden-fade');
      return;
    }

    overlayEl.classList.remove('hidden-fade');
    overlayLogo.classList.toggle('hidden', gameState !== STATE.IDLE);
    overlayBadge.classList.toggle('gameover', gameState === STATE.GAMEOVER);

    if (gameState === STATE.IDLE) {
      overlayBadge.textContent = 'READY';
      overlayTitle.textContent = 'NEON SNAKE';
      overlaySubtitle.textContent = 'Eat glowing food bricks, snatch timed golden bonuses, and keep growing.';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'START GAME';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'PAUSED';
      overlaySubtitle.textContent = 'Take a breather. Ready to slither?';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'RESUME';
    } else {
      overlayBadge.textContent = 'GAME OVER';
      overlayTitle.textContent = 'CRASHED!';
      overlaySubtitle.textContent = score >= bestScore && score > 0 ? 'New High Score!' : 'Good run! Try beating your record.';
      finalScoreEl.textContent = score.toLocaleString();
      finalLengthEl.textContent = String(snake.length);
      finalLevelEl.textContent = String(level);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'PLAY AGAIN';
    }
  }

  function startGame() {
    initBoardState();
    gameState = STATE.PLAYING;
    updateOverlay();
    window.soundFX.start();
    haptic(15);
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      gameState = STATE.PAUSED;
      updateOverlay();
    } else if (gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      lastTime = performance.now();
      updateOverlay();
    }
  }

  function queueDirection(nextDir) {
    if (gameState !== STATE.PLAYING) return;
    const refDir = dirQueue.length ? dirQueue[dirQueue.length - 1] : dirName;
    if (nextDir === refDir || DIRS[refDir].opp === nextDir) return;
    if (dirQueue.length < 2) {
      dirQueue.push(nextDir);
      window.soundFX.turn();
    }
  }

  function triggerGameOver() {
    gameState = STATE.GAMEOVER;
    shakeX = 10;
    spawnParticles(snake[0].x, snake[0].y, '#f43f5e', 20);
    window.soundFX.crash();
    haptic([40, 30, 60]);
    rumbleGamepad(220, 0.4, 0.8);
    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    updateStatsUI(false);
    updateOverlay();
  }

  function stepSnake() {
    prevSnake = snake.map((s) => ({ ...s }));
    if (dirQueue.length) {
      dirName = dirQueue.shift();
    }

    const d = DIRS[dirName];
    let nx = snake[0].x + d.x;
    let ny = snake[0].y + d.y;

    if (borderMode === 'wrap') {
      nx = (nx + COLS) % COLS;
      ny = (ny + ROWS) % ROWS;
    } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      triggerGameOver();
      return;
    }

    const ateFood = food && nx === food.x && ny === food.y;
    const ateBonus = bonus && nx === bonus.x && ny === bonus.y;
    const willGrow = ateFood || ateBonus;

    // Check self-collision (tail vacates unless growing)
    const checkLen = willGrow ? snake.length : snake.length - 1;
    for (let i = 0; i < checkLen; i++) {
      if (snake[i].x === nx && snake[i].y === ny) {
        triggerGameOver();
        return;
      }
    }

    snake.unshift({ x: nx, y: ny });
    if (!willGrow) {
      snake.pop();
    } else {
      prevSnake.push({ ...prevSnake[prevSnake.length - 1] });
    }

    if (ateFood) {
      applesEaten++;
      const pts = 10 * level;
      score += pts;
      spawnParticles(nx, ny, '#fb7185', 14);
      window.soundFX.eat(false);
      haptic(14);
      spawnCallout(calloutLayer, `+${pts}`, '#4ade80', true, 36);

      if (applesEaten % 5 === 0) {
        level++;
        boardFrame.classList.add('level-flash');
        setTimeout(() => boardFrame.classList.remove('level-flash'), 420);
        spawnCallout(calloutLayer, `SPEED ${level}!`, '#38bdf8', false, 28);
        window.soundFX.levelUp();

        if (!bonus) {
          const bCell = spawnEmptyCell();
          if (bCell) bonus = { ...bCell, ttl: 7000, maxTtl: 7000 };
        }
      }

      food = spawnEmptyCell();
      if (score > bestScore) {
        bestScore = score;
        saveBest(BEST_KEY, bestScore);
      }
      updateStatsUI(true);
    }

    if (ateBonus) {
      const pts = 50 * level;
      score += pts;
      spawnParticles(nx, ny, '#fde047', 22);
      window.soundFX.eat(true);
      haptic([18, 25, 22]);
      rumbleGamepad(100, 0.3, 0.5);
      spawnCallout(calloutLayer, `BONUS +${pts}!`, '#fbbf24', false, 32);
      bonus = null;
      if (score > bestScore) {
        bestScore = score;
        saveBest(BEST_KEY, bestScore);
      }
      updateStatsUI(true);
    }
  }

  function resizeCanvas() {
    const availW = Math.max(180, boardStage.clientWidth - 16);
    const availH = Math.max(220, boardStage.clientHeight - 16);
    cellSize = Math.max(12, Math.floor(Math.min(availW / COLS, availH / ROWS)));
    ctx = initDprCanvas(gameCanvas, COLS * cellSize, ROWS * cellSize);
  }

  function update(dtMs) {
    if (shakeX > 0.1) shakeX *= 0.85;
    else shakeX = 0;

    // Particles update even after crash
    const dtSec = dtMs / 1000;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.age >= p.life) particles.splice(i, 1);
    }

    if (gameState !== STATE.PLAYING) return;

    if (bonus) {
      bonus.ttl -= dtMs;
      if (bonus.ttl <= 0) bonus = null;
    }

    const interval = stepIntervalMs();
    stepAccum += dtMs;
    while (stepAccum >= interval) {
      stepAccum -= interval;
      stepSnake();
      if (gameState !== STATE.PLAYING) break;
    }
  }

  function render(now) {
    const w = COLS * cellSize;
    const h = ROWS * cellSize;

    ctx.save();
    if (shakeX > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeX, (Math.random() - 0.5) * shakeX * 0.6);
    }

    // Background & grid
    ctx.fillStyle = '#090d18';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = borderMode === 'wrap' ? 'rgba(56, 189, 248, 0.08)' : 'rgba(74, 222, 128, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      ctx.moveTo(c * cellSize + 0.5, 0);
      ctx.lineTo(c * cellSize + 0.5, h);
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.moveTo(0, r * cellSize + 0.5);
      ctx.lineTo(w, r * cellSize + 0.5);
    }
    ctx.stroke();

    // Border visual cue (solid vs portal dashed)
    ctx.save();
    ctx.lineWidth = 2;
    if (borderMode === 'wrap') {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    } else {
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.28)';
    }
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.restore();

    // Food with subtle pulse
    if (food) {
      const pulse = 0.85 + Math.sin(now * 0.008) * 0.15;
      ctx.save();
      ctx.shadowColor = 'rgba(244, 63, 94, 0.75)';
      ctx.shadowBlur = 12 * pulse;
      drawBrickCell(ctx, food.x * cellSize, food.y * cellSize, cellSize, STYLES.food, 1);
      ctx.restore();
    }

    // Bonus golden brick with timer ring
    if (bonus) {
      const ratio = Math.max(0, bonus.ttl / bonus.maxTtl);
      const bx = bonus.x * cellSize;
      const by = bonus.y * cellSize;
      ctx.save();
      ctx.shadowColor = 'rgba(234, 179, 8, 0.85)';
      ctx.shadowBlur = 14;
      drawBrickCell(ctx, bx, by, cellSize, STYLES.bonus, 0.65 + 0.35 * Math.sin(now * 0.015));
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx + cellSize / 2, by + cellSize / 2, cellSize * 0.56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.restore();
    }

    // Interpolated snake segments
    const t = gameState === STATE.PLAYING ? Math.min(1, stepAccum / stepIntervalMs()) : 1;
    for (let i = snake.length - 1; i >= 0; i--) {
      const curr = snake[i];
      const prev = prevSnake[i] || curr;
      let ix = curr.x;
      let iy = curr.y;

      // Skip interpolation across portal wrap jump
      if (Math.abs(curr.x - prev.x) <= 1 && Math.abs(curr.y - prev.y) <= 1) {
        ix = prev.x + (curr.x - prev.x) * t;
        iy = prev.y + (curr.y - prev.y) * t;
      }

      const style = i === 0 ? STYLES.head : i % 2 === 0 ? STYLES.bodyA : STYLES.bodyB;
      const alpha = i === 0 ? 1 : Math.max(0.68, 1 - i * 0.008);
      ctx.save();
      if (i === 0) {
        ctx.shadowColor = 'rgba(74, 222, 128, 0.7)';
        ctx.shadowBlur = 10;
      }
      drawBrickCell(ctx, ix * cellSize, iy * cellSize, cellSize, style, alpha);

      // Draw crisp eyes on head
      if (i === 0) {
        const cx = (ix + 0.5) * cellSize;
        const cy = (iy + 0.5) * cellSize;
        const eyeR = Math.max(1.5, cellSize * 0.09);
        const off = cellSize * 0.18;
        ctx.fillStyle = '#052e16';
        let e1, e2;
        if (dirName === 'right') { e1 = [cx + off, cy - off]; e2 = [cx + off, cy + off]; }
        else if (dirName === 'left') { e1 = [cx - off, cy - off]; e2 = [cx - off, cy + off]; }
        else if (dirName === 'up') { e1 = [cx - off, cy - off]; e2 = [cx + off, cy - off]; }
        else { e1 = [cx - off, cy + off]; e2 = [cx + off, cy + off]; }
        ctx.beginPath();
        ctx.arc(e1[0], e1[1], eyeR, 0, Math.PI * 2);
        ctx.arc(e2[0], e2[1], eyeR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      const a = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    ctx.restore();
  }

  function pollGamepad() {
    gpTracker.poll(({ gp, isPressed, justPressed }) => {
      if (justPressed(9) || justPressed(8)) {
        if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) togglePause();
        else startGame();
      } else if (gameState !== STATE.PLAYING && justPressed(0)) {
        if (gameState === STATE.PAUSED) togglePause();
        else startGame();
      } else if (gameState === STATE.PLAYING) {
        const axX = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
        const axY = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
        if (justPressed(12) || axY < -0.55) queueDirection('up');
        else if (justPressed(13) || axY > 0.55) queueDirection('down');
        else if (justPressed(14) || axX < -0.55) queueDirection('left');
        else if (justPressed(15) || axX > 0.55) queueDirection('right');
      }
    });
  }

  function tick(now) {
    const dt = Math.min(50, Math.max(0, now - lastTime));
    lastTime = now;
    pollGamepad();
    update(dt);
    render(now);
    requestAnimationFrame(tick);
  }

  // Keyboard
  document.addEventListener('keydown', (e) => {
    window.soundFX.unlock();
    if (e.code === 'KeyP' || e.code === 'Escape') {
      e.preventDefault();
      if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) togglePause();
      return;
    }

    if (gameState !== STATE.PLAYING) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (gameState === STATE.PAUSED) togglePause();
        else startGame();
      }
      return;
    }

    switch (e.code) {
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        queueDirection('up');
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        queueDirection('down');
        break;
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        queueDirection('left');
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        queueDirection('right');
        break;
    }
  });

  // Touch D-Pad
  document.querySelectorAll('[data-dir]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      btn.classList.add('is-pressed');
      if (gameState === STATE.PLAYING) queueDirection(btn.dataset.dir);
    });
    const rel = () => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
  });

  // Board Swipe Gestures
  let swipe = null;
  gameCanvas.addEventListener('pointerdown', (e) => {
    if (gameState !== STATE.PLAYING) return;
    e.preventDefault();
    window.soundFX.unlock();
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });

  gameCanvas.addEventListener('pointermove', (e) => {
    if (!swipe || e.pointerId !== swipe.id || gameState !== STATE.PLAYING) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (Math.hypot(dx, dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      queueDirection(dx > 0 ? 'right' : 'left');
    } else {
      queueDirection(dy > 0 ? 'down' : 'up');
    }
    swipe.x = e.clientX;
    swipe.y = e.clientY;
  });

  const endSwipe = (e) => {
    if (swipe && e.pointerId === swipe.id) swipe = null;
  };
  gameCanvas.addEventListener('pointerup', endSwipe);
  gameCanvas.addEventListener('pointercancel', endSwipe);

  btnPrimary.addEventListener('click', () => {
    window.soundFX.unlock();
    if (gameState === STATE.PAUSED) togglePause();
    else startGame();
  });

  btnPause.addEventListener('click', () => {
    window.soundFX.unlock();
    if (gameState === STATE.IDLE || gameState === STATE.GAMEOVER) startGame();
    else togglePause();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && gameState === STATE.PLAYING) {
      gameState = STATE.PAUSED;
      updateOverlay();
    }
  });

  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      resizeCanvas();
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

  initBoardState();
  updateOverlay();
  resizeCanvas();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
