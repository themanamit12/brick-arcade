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

  const LOGICAL_W = 320;
  const LOGICAL_H = 540;
  const LANES = 4;
  const ROAD_LEFT = 24;
  const ROAD_W = LOGICAL_W - ROAD_LEFT * 2;
  const LANE_W = ROAD_W / LANES;
  const BRICK_SZ = 15;
  const BEST_KEY = 'racing_best';

  const STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', GAMEOVER: 'gameover' };

  const PLAYER_STYLE = { fill: '#06b6d4', light: '#67e8f9', dark: '#0e7490' };
  const RIVAL_STYLES = [
    { fill: '#f43f5e', light: '#fda4af', dark: '#9f1239' },
    { fill: '#f97316', light: '#fdba74', dark: '#9a3412' },
    { fill: '#a855f7', light: '#d8b4fe', dark: '#6b21a8' },
    { fill: '#eab308', light: '#fef08a', dark: '#a16207' }
  ];
  const WALL_STYLE = { fill: '#334155', light: '#64748b', dark: '#1e293b' };

  // Classic 3x4 brick car mask
  const CAR_MASK = [
    [0, 1, 0],
    [1, 1, 1],
    [0, 1, 0],
    [1, 0, 1]
  ];

  const boardStage = document.querySelector('.board-stage');
  const boardFrame = document.getElementById('board-frame');
  const gameCanvas = document.getElementById('game-canvas');
  let ctx = gameCanvas.getContext('2d');
  let scaleFactor = 1;

  const calloutLayer = document.getElementById('callout-layer');
  const overlayEl = document.getElementById('game-overlay');
  const overlayLogo = document.getElementById('overlay-logo');
  const overlayBadge = document.getElementById('overlay-badge');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayStats = document.getElementById('overlay-stats');
  const finalScoreEl = document.getElementById('final-score');
  const finalPassedEl = document.getElementById('final-passed');
  const finalLevelEl = document.getElementById('final-level');
  const btnPrimary = document.getElementById('btn-primary-action');
  const btnPause = document.getElementById('btn-pause');

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLevelEl = document.getElementById('stat-level');
  const statLivesEl = document.getElementById('stat-lives');

  initSoundControls(() => window.soundFX.overtake());
  const gpTracker = createGamepadTracker();

  let gameState = STATE.IDLE;
  let score = 0;
  let bestScore = loadBest(BEST_KEY);
  let gear = 1;
  let armor = 3;
  let carsPassed = 0;

  let playerLane = 1;
  let playerX = laneCenterX(1);
  const playerY = LOGICAL_H - 78;
  let hasShield = false;
  let invulnTimer = 0;
  let turboActive = false;

  let roadScroll = 0;
  let spawnDist = 0;
  let rivals = [];
  let pickups = [];
  let particles = [];
  let shakeAmp = 0;
  let lastTime = 0;
  let gpSteerLock = 0;

  function laneCenterX(lane) {
    return ROAD_LEFT + (lane + 0.5) * LANE_W;
  }

  function drawBrickCar(cx, cy, style, alpha = 1) {
    const startX = cx - (3 * BRICK_SZ) / 2;
    const startY = cy - (4 * BRICK_SZ) / 2;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        if (!CAR_MASK[r][c]) continue;
        drawBrickCell(ctx, startX + c * BRICK_SZ, startY + r * BRICK_SZ, BRICK_SZ, style, alpha);
      }
    }
  }

  function startGame() {
    score = 0;
    gear = 1;
    armor = 3;
    carsPassed = 0;
    playerLane = 1;
    playerX = laneCenterX(1);
    hasShield = false;
    invulnTimer = 0;
    turboActive = false;
    rivals = [];
    pickups = [];
    particles = [];
    spawnDist = 0;
    shakeAmp = 0;
    gameState = STATE.PLAYING;
    updateStatsUI(false);
    updateOverlay();
    window.soundFX.start();
    haptic(15);
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      turboActive = false;
      gameState = STATE.PAUSED;
      updateOverlay();
    } else if (gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      lastTime = performance.now();
      updateOverlay();
    }
  }

  function steer(delta) {
    if (gameState !== STATE.PLAYING) return;
    const next = Math.max(0, Math.min(LANES - 1, playerLane + delta));
    if (next !== playerLane) {
      playerLane = next;
      window.soundFX.turn();
      haptic(8);
    }
  }

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLevelEl.textContent = String(gear);
    statLivesEl.textContent = hasShield ? `${armor}+` : String(armor);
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
      overlayTitle.textContent = 'BRICK RACING';
      overlaySubtitle.textContent = 'Weave through 4 lanes of rival brick cars. Hold Turbo for double overtake points!';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'START RACE';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'PIT STOP';
      overlaySubtitle.textContent = 'Engines idling. Ready to hit the highway?';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'RESUME';
    } else {
      overlayBadge.textContent = 'CRASHED OUT';
      overlayTitle.textContent = 'WRECKED!';
      overlaySubtitle.textContent = score >= bestScore && score > 0 ? 'New Track Record!' : 'Tough traffic! Hit the track again.';
      finalScoreEl.textContent = score.toLocaleString();
      finalPassedEl.textContent = String(carsPassed);
      finalLevelEl.textContent = String(gear);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'RACE AGAIN';
    }
  }

  function spawnParticles(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 200;
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 4,
        color,
        age: 0,
        life: 0.4 + Math.random() * 0.25
      });
    }
  }

  function spawnWave() {
    // Choose 1 or 2 lanes (never blocking all lanes, and at higher gear up to 2-3 with guaranteed gap)
    const maxCars = gear >= 3 ? (Math.random() < 0.45 ? 3 : 2) : (Math.random() < 0.5 ? 2 : 1);
    const lanes = [0, 1, 2, 3];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const chosen = lanes.slice(0, maxCars);
    const freeLane = lanes[maxCars];

    for (const ln of chosen) {
      rivals.push({
        lane: ln,
        x: laneCenterX(ln),
        y: -48,
        speedOffset: (Math.random() - 0.5) * 35,
        style: RIVAL_STYLES[Math.floor(Math.random() * RIVAL_STYLES.length)],
        passed: false
      });
    }

    // Occasional pickup in the guaranteed open lane
    if (freeLane !== undefined && Math.random() < 0.16) {
      const kind = !hasShield && Math.random() < 0.45 ? 'shield' : 'nitro';
      pickups.push({
        lane: freeLane,
        x: laneCenterX(freeLane),
        y: -44,
        kind
      });
    }
  }

  function update(dtMs) {
    const dt = dtMs / 1000;
    if (shakeAmp > 0.1) shakeAmp *= 0.86;
    else shakeAmp = 0;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.age >= p.life) particles.splice(i, 1);
    }

    if (gameState !== STATE.PLAYING) return;

    if (invulnTimer > 0) invulnTimer -= dt;

    // Smooth steering interpolation
    const targetX = laneCenterX(playerLane);
    playerX += (targetX - playerX) * Math.min(1, dt * 18);

    const baseSpeed = 230 + (gear - 1) * 38;
    const roadSpeed = turboActive ? baseSpeed * 1.75 : baseSpeed;
    roadScroll = (roadScroll + roadSpeed * dt) % 40;

    spawnDist += roadSpeed * dt;
    const waveSpacing = Math.max(128, 195 - (gear - 1) * 9);
    if (spawnDist >= waveSpacing) {
      spawnDist = 0;
      spawnWave();
    }

    // Turbo exhaust particles
    if (turboActive && Math.random() < 0.65) {
      particles.push({
        x: playerX + (Math.random() - 0.5) * 14,
        y: playerY + 32,
        vx: (Math.random() - 0.5) * 30,
        vy: 140 + Math.random() * 80,
        size: 3 + Math.random() * 3,
        color: Math.random() < 0.5 ? '#fbbf24' : '#f43f5e',
        age: 0,
        life: 0.22
      });
    }

    // Update pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.y += roadSpeed * dt;
      if (Math.abs(pk.x - playerX) < 28 && Math.abs(pk.y - playerY) < 34) {
        window.soundFX.powerup();
        haptic(18);
        if (pk.kind === 'shield') {
          hasShield = true;
          spawnCallout(calloutLayer, 'SHIELD ON!', '#38bdf8', false, 40);
        } else {
          score += 150;
          spawnCallout(calloutLayer, 'NITRO +150!', '#fbbf24', false, 40);
        }
        if (score > bestScore) {
          bestScore = score;
          saveBest(BEST_KEY, bestScore);
        }
        updateStatsUI(true);
        pickups.splice(i, 1);
        continue;
      }
      if (pk.y > LOGICAL_H + 40) pickups.splice(i, 1);
    }

    // Update rival cars
    for (let i = rivals.length - 1; i >= 0; i--) {
      const rv = rivals[i];
      rv.y += (roadSpeed + rv.speedOffset) * dt;

      // Collision check (car box ~ 38x54)
      if (
        invulnTimer <= 0 &&
        Math.abs(rv.x - playerX) < 34 &&
        Math.abs(rv.y - playerY) < 50
      ) {
        spawnParticles(rv.x, rv.y, rv.style.fill, 22);
        rivals.splice(i, 1);
        shakeAmp = 12;

        if (hasShield) {
          hasShield = false;
          invulnTimer = 1.0;
          window.soundFX.explode();
          haptic(25);
          rumbleGamepad(140, 0.35, 0.6);
          spawnCallout(calloutLayer, 'SHIELD SAVED!', '#38bdf8', false, 36);
          updateStatsUI(false);
          continue;
        }

        armor--;
        invulnTimer = 1.4;
        window.soundFX.crash();
        haptic([40, 30, 60]);
        rumbleGamepad(220, 0.45, 0.85);
        spawnCallout(calloutLayer, armor > 0 ? 'HIT!' : 'WRECKED!', '#f43f5e', false, 38);

        if (armor <= 0) {
          gameState = STATE.GAMEOVER;
          updateStatsUI(false);
          updateOverlay();
          return;
        }
        updateStatsUI(false);
        continue;
      }

      if (!rv.passed && rv.y > playerY + 34) {
        rv.passed = true;
        carsPassed++;
        const pts = (turboActive ? 20 : 10) * gear;
        score += pts;
        window.soundFX.overtake();

        if (carsPassed % 12 === 0) {
          gear++;
          boardFrame.classList.add('level-flash');
          setTimeout(() => boardFrame.classList.remove('level-flash'), 420);
          window.soundFX.levelUp();
          spawnCallout(calloutLayer, `GEAR ${gear}!`, '#fbbf24', false, 30);
        }

        if (score > bestScore) {
          bestScore = score;
          saveBest(BEST_KEY, bestScore);
        }
        updateStatsUI(true);
      }

      if (rv.y > LOGICAL_H + 60) {
        rivals.splice(i, 1);
      }
    }
  }

  function render(now) {
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (shakeAmp > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp * 0.6);
    }

    // Asphalt background
    ctx.fillStyle = '#090d18';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Side shoulders
    ctx.fillStyle = '#0d1426';
    ctx.fillRect(0, 0, ROAD_LEFT, LOGICAL_H);
    ctx.fillRect(LOGICAL_W - ROAD_LEFT, 0, ROAD_LEFT, LOGICAL_H);

    // Brick guardrails scrolling
    for (let y = -40 + (roadScroll % 40); y < LOGICAL_H + 20; y += 20) {
      const lit = Math.floor((y - roadScroll) / 20) % 2 === 0;
      const wallCol = lit ? WALL_STYLE : { fill: '#1e293b', light: '#475569', dark: '#0f172a' };
      drawBrickCell(ctx, 4, y, 16, wallCol, 0.9);
      drawBrickCell(ctx, LOGICAL_W - 20, y, 16, wallCol, 0.9);
    }

    // Lane dividers
    ctx.strokeStyle = turboActive ? 'rgba(251, 191, 36, 0.35)' : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 22]);
    ctx.lineDashOffset = -roadScroll;
    for (let ln = 1; ln < LANES; ln++) {
      const lx = ROAD_LEFT + ln * LANE_W;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, LOGICAL_H);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Pickups
    for (const pk of pickups) {
      ctx.save();
      const isShield = pk.kind === 'shield';
      ctx.shadowColor = isShield ? '#38bdf8' : '#fbbf24';
      ctx.shadowBlur = 14;
      ctx.fillStyle = isShield ? 'rgba(56, 189, 248, 0.22)' : 'rgba(251, 191, 36, 0.22)';
      ctx.strokeStyle = isShield ? '#38bdf8' : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 10px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isShield ? 'S' : 'N', pk.x, pk.y + 0.5);
      ctx.restore();
    }

    // Rivals
    for (const rv of rivals) {
      ctx.save();
      ctx.shadowColor = rv.style.fill;
      ctx.shadowBlur = 10;
      drawBrickCar(rv.x, rv.y, rv.style, 1);
      ctx.restore();
    }

    // Player car
    const blinkHide = invulnTimer > 0 && Math.floor(now / 80) % 2 === 0;
    if (!blinkHide) {
      ctx.save();
      ctx.shadowColor = turboActive ? '#fbbf24' : '#38bdf8';
      ctx.shadowBlur = turboActive ? 18 : 12;
      drawBrickCar(playerX, playerY, PLAYER_STYLE, 1);
      ctx.restore();
    }

    // Shield ring
    if (hasShield) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(playerX, playerY, 29, 36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    ctx.restore();
  }

  function resizeCanvas() {
    const availW = Math.max(190, boardStage.clientWidth - 16);
    const availH = Math.max(260, boardStage.clientHeight - 16);
    scaleFactor = Math.min(availW / LOGICAL_W, availH / LOGICAL_H);
    const cssW = Math.floor(LOGICAL_W * scaleFactor);
    const cssH = Math.floor(LOGICAL_H * scaleFactor);
    scaleFactor = cssW / LOGICAL_W;
    ctx = initDprCanvas(gameCanvas, cssW, cssH);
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
        const now = performance.now();
        if (justPressed(14) || (axX < -0.55 && now - gpSteerLock > 170)) {
          gpSteerLock = now;
          steer(-1);
        } else if (justPressed(15) || (axX > 0.55 && now - gpSteerLock > 170)) {
          gpSteerLock = now;
          steer(1);
        }
        turboActive = isPressed(0) || isPressed(12);
      }
    });
  }

  function tick(now) {
    const dt = Math.min(40, Math.max(0, now - lastTime));
    lastTime = now;
    pollGamepad();
    update(dt);
    render(now);
    requestAnimationFrame(tick);
  }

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

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      if (!e.repeat) steer(-1);
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      if (!e.repeat) steer(1);
    } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
      e.preventDefault();
      if (!turboActive) window.soundFX.boost();
      turboActive = true;
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
      turboActive = false;
    }
  });

  // Canvas swipe or tap lane
  let swipe = null;
  gameCanvas.addEventListener('pointerdown', (e) => {
    if (gameState !== STATE.PLAYING) return;
    e.preventDefault();
    window.soundFX.unlock();
    swipe = { id: e.pointerId, startX: e.clientX, startY: e.clientY, swiped: false };
  });

  gameCanvas.addEventListener('pointermove', (e) => {
    if (!swipe || e.pointerId !== swipe.id || gameState !== STATE.PLAYING || swipe.swiped) return;
    const dx = e.clientX - swipe.startX;
    if (Math.abs(dx) >= 24) {
      swipe.swiped = true;
      steer(dx > 0 ? 1 : -1);
    }
  });

  const endSwipe = (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    if (!swipe.swiped && gameState === STATE.PLAYING) {
      const rect = gameCanvas.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
      const tappedLane = Math.max(0, Math.min(LANES - 1, Math.floor((relX - ROAD_LEFT) / LANE_W)));
      if (tappedLane < playerLane) steer(-1);
      else if (tappedLane > playerLane) steer(1);
    }
    swipe = null;
  };
  gameCanvas.addEventListener('pointerup', endSwipe);
  gameCanvas.addEventListener('pointercancel', endSwipe);

  // Touch controls
  document.querySelectorAll('[data-action]').forEach((btn) => {
    const action = btn.dataset.action;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      btn.classList.add('is-pressed');
      if (gameState !== STATE.PLAYING) return;
      if (action === 'left') steer(-1);
      else if (action === 'right') steer(1);
      else if (action === 'boost') {
        if (!turboActive) window.soundFX.boost();
        turboActive = true;
      }
    });
    const rel = () => {
      btn.classList.remove('is-pressed');
      if (action === 'boost') turboActive = false;
    };
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
  });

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
      turboActive = false;
      gameState = STATE.PAUSED;
      updateOverlay();
    }
  });

  window.addEventListener('blur', () => {
    turboActive = false;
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

  updateStatsUI(false);
  updateOverlay();
  resizeCanvas();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
