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
    createGamepadTracker
  } = window.ArcadeShell;

  const LOGICAL_W = 360;
  const LOGICAL_H = 540;
  const BEST_KEY = 'breaker_best';

  const STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', GAMEOVER: 'gameover' };

  const BRICK_PALETTE = [
    { fill: '#f43f5e', light: '#fda4af', dark: '#9f1239' }, // Row 0 rose
    { fill: '#f97316', light: '#fdba74', dark: '#9a3412' }, // Row 1 orange
    { fill: '#eab308', light: '#fef08a', dark: '#a16207' }, // Row 2 gold
    { fill: '#22c55e', light: '#86efac', dark: '#15803d' }, // Row 3 emerald
    { fill: '#06b6d4', light: '#67e8f9', dark: '#0e7490' }, // Row 4 cyan
    { fill: '#a855f7', light: '#d8b4fe', dark: '#6b21a8' }  // Row 5 purple
  ];

  const STEEL_STYLE = { fill: '#94a3b8', light: '#e2e8f0', dark: '#475569' };
  const BOMB_STYLE = { fill: '#ec4899', light: '#fbcfe8', dark: '#9d174d' };

  const POWERUP_TYPES = [
    { type: 'wide', label: 'WIDE', color: '#38bdf8' },
    { type: 'multi', label: 'MULTI', color: '#c084fc' },
    { type: 'laser', label: 'LASER', color: '#f43f5e' },
    { type: 'life', label: '+LIFE', color: '#4ade80' }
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
  const finalLevelEl = document.getElementById('final-level');
  const finalBricksEl = document.getElementById('final-bricks');
  const btnPrimary = document.getElementById('btn-primary-action');
  const btnPause = document.getElementById('btn-pause');

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLevelEl = document.getElementById('stat-level');
  const statLivesEl = document.getElementById('stat-lives');

  initSoundControls(() => window.soundFX.paddleHit());
  const gpTracker = createGamepadTracker();

  let gameState = STATE.IDLE;
  let score = 0;
  let bestScore = loadBest(BEST_KEY);
  let stage = 1;
  let lives = 3;
  let bricksBroken = 0;
  let combo = 0;

  let paddle = { x: LOGICAL_W / 2, y: LOGICAL_H - 36, w: 84, baseW: 84, h: 13 };
  let wideTimer = 0;
  let laserTimer = 0;
  let laserCooldown = 0;

  let balls = [];
  let bricks = [];
  let powerups = [];
  let lasers = [];
  let particles = [];
  let shakeAmp = 0;

  const input = { left: false, right: false, fire: false };
  let lastTime = 0;

  function buildStage(num) {
    bricks = [];
    const cols = 8;
    const rows = Math.min(7, 5 + Math.floor((num - 1) / 2));
    const marginX = 18;
    const gap = 5;
    const bw = (LOGICAL_W - marginX * 2 - gap * (cols - 1)) / cols;
    const bh = 18;
    const topY = 58;
    const pattern = (num - 1) % 4;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Pattern holes
        if (pattern === 1 && (r + c) % 2 === 1 && r > 1) continue;
        if (pattern === 2 && Math.abs(c - 3.5) + r < 2.2) continue;
        if (pattern === 3 && (c === 3 || c === 4) && r % 2 === 0) continue;

        let hp = 1;
        let isBomb = false;

        if ((num >= 2 && r === 0) || (num >= 3 && r === rows - 1 && (c === 0 || c === cols - 1))) {
          hp = num >= 4 ? 3 : 2;
        } else if (r === 2 && (c === 2 || c === 5) && num >= 2) {
          isBomb = true;
        } else if (r === 1 && c === 4 && num === 1) {
          isBomb = true;
        }

        bricks.push({
          x: marginX + c * (bw + gap),
          y: topY + r * (bh + gap),
          w: bw,
          h: bh,
          hp,
          maxHp: hp,
          isBomb,
          style: isBomb ? BOMB_STYLE : (hp > 1 ? STEEL_STYLE : BRICK_PALETTE[r % BRICK_PALETTE.length]),
          hitFlash: 0
        });
      }
    }
  }

  function resetPaddleAndBall() {
    paddle.w = wideTimer > 0 ? 124 : paddle.baseW;
    paddle.x = LOGICAL_W / 2;
    balls = [{
      x: paddle.x,
      y: paddle.y - 8,
      vx: (Math.random() < 0.5 ? -1 : 1) * 145,
      vy: -(270 + Math.min(110, (stage - 1) * 18)),
      r: 6.5,
      stuck: true,
      trail: []
    }];
  }

  function startGame() {
    score = 0;
    stage = 1;
    lives = 3;
    bricksBroken = 0;
    combo = 0;
    wideTimer = 0;
    laserTimer = 0;
    powerups = [];
    lasers = [];
    particles = [];
    buildStage(stage);
    resetPaddleAndBall();
    gameState = STATE.PLAYING;
    updateStatsUI(false);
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

  function launchOrFire() {
    if (gameState !== STATE.PLAYING) return;
    let launched = false;
    for (const b of balls) {
      if (b.stuck) {
        b.stuck = false;
        launched = true;
      }
    }
    if (launched) {
      window.soundFX.paddleHit();
      haptic(10);
      return;
    }

    if (laserTimer > 0 && laserCooldown <= 0) {
      lasers.push({ x: paddle.x - paddle.w * 0.36, y: paddle.y - 8 });
      lasers.push({ x: paddle.x + paddle.w * 0.36, y: paddle.y - 8 });
      laserCooldown = 0.22;
      window.soundFX.shoot();
    }
  }

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLevelEl.textContent = String(stage);
    statLivesEl.textContent = String(lives);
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
      overlayTitle.textContent = 'BRICK BREAKER';
      overlaySubtitle.textContent = 'Ricochet the energy ball, catch power-ups, and smash every brick wall.';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'START GAME';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'PAUSED';
      overlaySubtitle.textContent = 'Keep your eyes on the bounce!';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'RESUME';
    } else {
      overlayBadge.textContent = 'GAME OVER';
      overlayTitle.textContent = 'OUT OF BALLS';
      overlaySubtitle.textContent = score >= bestScore && score > 0 ? 'New High Score!' : 'Great effort! Ready for another run?';
      finalScoreEl.textContent = score.toLocaleString();
      finalLevelEl.textContent = String(stage);
      finalBricksEl.textContent = String(bricksBroken);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'PLAY AGAIN';
    }
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 170;
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 3.5,
        color,
        age: 0,
        life: 0.35 + Math.random() * 0.25
      });
    }
  }

  function destroyBrick(brick) {
    const queue = [brick];
    const processed = new Set();

    while (queue.length > 0) {
      const curr = queue.shift();
      if (processed.has(curr)) continue;
      processed.add(curr);

      const idx = bricks.indexOf(curr);
      if (idx === -1) continue;
      bricks.splice(idx, 1);

      bricksBroken++;
      combo++;
      const pts = (curr.isBomb ? 40 : 15 * curr.maxHp) + Math.min(50, combo * 5);
      score += pts;

      spawnParticles(curr.x + curr.w / 2, curr.y + curr.h / 2, curr.style.fill, curr.isBomb ? 20 : 12);

      if (curr.isBomb) {
        shakeAmp = 8;
        window.soundFX.explode();
        rumbleGamepad(140, 0.35, 0.65);
        spawnCallout(calloutLayer, 'BOOM!', '#f472b6', false, 34);
        const bx = curr.x + curr.w / 2;
        const by = curr.y + curr.h / 2;
        for (const nb of bricks) {
          if (processed.has(nb)) continue;
          const dist = Math.hypot((nb.x + nb.w / 2) - bx, (nb.y + nb.h / 2) - by);
          if (dist < 76) {
            nb.hp = 0;
            queue.push(nb);
          }
        }
      } else {
        window.soundFX.brickBreak(combo);
        if (combo >= 5 && combo % 5 === 0) {
          spawnCallout(calloutLayer, `${combo}x COMBO!`, '#fbbf24', true, 36);
        }
      }

      // Powerup drop chance
      if (Math.random() < 0.18) {
        const def = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
        powerups.push({
          x: curr.x + curr.w / 2,
          y: curr.y + curr.h / 2,
          vy: 120,
          w: 44,
          h: 16,
          ...def
        });
      }
    }

    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    updateStatsUI(true);
  }

  function hitBrick(brick) {
    brick.hp--;
    brick.hitFlash = 0.12;
    if (brick.hp <= 0) {
      destroyBrick(brick);
    } else {
      window.soundFX.brickHit();
      spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#e2e8f0', 5);
    }
  }

  function applyPowerup(pu) {
    window.soundFX.powerup();
    haptic(18);
    spawnCallout(calloutLayer, pu.label, pu.color, false, 44);
    score += 30;

    if (pu.type === 'wide') {
      wideTimer = 10;
      paddle.w = 124;
    } else if (pu.type === 'laser') {
      laserTimer = 8;
    } else if (pu.type === 'life') {
      lives = Math.min(5, lives + 1);
    } else if (pu.type === 'multi') {
      const clones = [];
      for (const b of balls) {
        if (b.stuck) b.stuck = false;
        const spd = Math.hypot(b.vx, b.vy) || 300;
        const baseAng = Math.atan2(b.vy, b.vx);
        [-0.35, 0.35].forEach((offset) => {
          if (balls.length + clones.length < 9) {
            clones.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseAng + offset) * spd,
              vy: Math.sin(baseAng + offset) * spd,
              r: b.r,
              stuck: false,
              trail: []
            });
          }
        });
      }
      balls.push(...clones);
    }

    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    updateStatsUI(true);
  }

  function advanceStage() {
    stage++;
    score += 150 * stage;
    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    boardFrame.classList.add('level-flash');
    setTimeout(() => boardFrame.classList.remove('level-flash'), 450);
    window.soundFX.levelUp();
    spawnCallout(calloutLayer, `STAGE ${stage}!`, '#fbbf24', false, 36);
    powerups = [];
    lasers = [];
    buildStage(stage);
    resetPaddleAndBall();
    updateStatsUI(true);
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

    if (wideTimer > 0) {
      wideTimer -= dt;
      if (wideTimer <= 0) paddle.w = paddle.baseW;
    }
    if (laserTimer > 0) laserTimer -= dt;
    if (laserCooldown > 0) laserCooldown -= dt;

    // Paddle movement
    const paddleSpd = 380;
    if (input.left && !input.right) paddle.x -= paddleSpd * dt;
    else if (input.right && !input.left) paddle.x += paddleSpd * dt;
    paddle.x = Math.max(paddle.w / 2 + 4, Math.min(LOGICAL_W - paddle.w / 2 - 4, paddle.x));

    if (input.fire && laserTimer > 0 && laserCooldown <= 0) {
      launchOrFire();
    }

    // Lasers
    for (let i = lasers.length - 1; i >= 0; i--) {
      const l = lasers[i];
      l.y -= 520 * dt;
      if (l.y < -10) {
        lasers.splice(i, 1);
        continue;
      }
      for (let j = bricks.length - 1; j >= 0; j--) {
        const br = bricks[j];
        if (l.x >= br.x && l.x <= br.x + br.w && l.y >= br.y && l.y <= br.y + br.h) {
          lasers.splice(i, 1);
          hitBrick(br);
          break;
        }
      }
    }

    // Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      pu.y += pu.vy * dt;
      if (
        pu.y + pu.h / 2 >= paddle.y - paddle.h / 2 &&
        pu.y - pu.h / 2 <= paddle.y + paddle.h / 2 &&
        Math.abs(pu.x - paddle.x) <= paddle.w / 2 + pu.w / 2
      ) {
        applyPowerup(pu);
        powerups.splice(i, 1);
        continue;
      }
      if (pu.y > LOGICAL_H + 20) powerups.splice(i, 1);
    }

    // Balls
    for (let bi = balls.length - 1; bi >= 0; bi--) {
      const b = balls[bi];
      if (b.stuck) {
        b.x = paddle.x;
        b.y = paddle.y - paddle.h / 2 - b.r - 1;
        continue;
      }

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 7) b.trail.shift();

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Wall bounce
      if (b.x - b.r < 0) {
        b.x = b.r;
        b.vx = Math.abs(b.vx);
        window.soundFX.wallBounce();
      } else if (b.x + b.r > LOGICAL_W) {
        b.x = LOGICAL_W - b.r;
        b.vx = -Math.abs(b.vx);
        window.soundFX.wallBounce();
      }
      if (b.y - b.r < 0) {
        b.y = b.r;
        b.vy = Math.abs(b.vy);
        window.soundFX.wallBounce();
      }

      // Paddle bounce
      if (
        b.vy > 0 &&
        b.y + b.r >= paddle.y - paddle.h / 2 &&
        b.y - b.r <= paddle.y + paddle.h / 2 &&
        b.x + b.r >= paddle.x - paddle.w / 2 &&
        b.x - b.r <= paddle.x + paddle.w / 2
      ) {
        const rel = Math.max(-1, Math.min(1, (b.x - paddle.x) / (paddle.w / 2)));
        const angle = rel * (Math.PI * 0.36); // up to ~65 deg
        const spd = Math.min(460, Math.hypot(b.vx, b.vy) * 1.015);
        b.vx = Math.sin(angle) * spd;
        b.vy = -Math.cos(angle) * spd;
        b.y = paddle.y - paddle.h / 2 - b.r - 0.5;
        combo = 0;
        window.soundFX.paddleHit();
        haptic(8);
      }

      // Brick collisions
      for (let ji = bricks.length - 1; ji >= 0; ji--) {
        const br = bricks[ji];
        const closestX = Math.max(br.x, Math.min(b.x, br.x + br.w));
        const closestY = Math.max(br.y, Math.min(b.y, br.y + br.h));
        const dx = b.x - closestX;
        const dy = b.y - closestY;

        if (dx * dx + dy * dy <= b.r * b.r) {
          const overlapLeft = b.x + b.r - br.x;
          const overlapRight = br.x + br.w - (b.x - b.r);
          const overlapTop = b.y + b.r - br.y;
          const overlapBottom = br.y + br.h - (b.y - b.r);
          const minOverlapX = Math.min(overlapLeft, overlapRight);
          const minOverlapY = Math.min(overlapTop, overlapBottom);

          if (minOverlapX < minOverlapY) {
            b.vx = -b.vx;
          } else {
            b.vy = -b.vy;
          }

          // Guard flat horizontal loop
          if (Math.abs(b.vy) < 80) {
            b.vy = (b.vy >= 0 ? 1 : -1) * 90;
          }

          hitBrick(br);
          break;
        }
      }

      // Fell below bottom
      if (b.y - b.r > LOGICAL_H + 10) {
        balls.splice(bi, 1);
      }
    }

    // Lose life if all balls lost
    if (balls.length === 0) {
      lives--;
      combo = 0;
      wideTimer = 0;
      laserTimer = 0;
      shakeAmp = 9;
      window.soundFX.crash();
      haptic([35, 30, 50]);
      rumbleGamepad(180, 0.35, 0.7);
      if (lives <= 0) {
        gameState = STATE.GAMEOVER;
        updateStatsUI(false);
        updateOverlay();
        return;
      }
      resetPaddleAndBall();
      updateStatsUI(false);
    }

    for (const br of bricks) {
      if (br.hitFlash > 0) br.hitFlash -= dt;
    }

    if (bricks.length === 0) {
      advanceStage();
    }
  }

  function render() {
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (shakeAmp > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp * 0.6);
    }

    // Playfield background
    ctx.fillStyle = '#090d18';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 36; x < LOGICAL_W; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, LOGICAL_H);
      ctx.stroke();
    }
    for (let y = 36; y < LOGICAL_H; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(LOGICAL_W, y + 0.5);
      ctx.stroke();
    }

    // Bricks
    for (const br of bricks) {
      const s = br.style;
      ctx.save();
      ctx.fillStyle = br.hitFlash > 0 ? '#ffffff' : s.fill;
      ctx.beginPath();
      ctx.roundRect(br.x, br.y, br.w, br.h, 4);
      ctx.fill();

      ctx.fillStyle = s.light;
      ctx.globalAlpha = 0.4;
      ctx.fillRect(br.x + 2, br.y + 1.5, br.w - 4, 4);

      ctx.fillStyle = s.dark;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(br.x + 2, br.y + br.h - 4, br.w - 4, 3);

      // Armor / Bomb marker
      ctx.globalAlpha = 0.9;
      if (br.isBomb) {
        ctx.fillStyle = '#fff1f2';
        ctx.beginPath();
        ctx.arc(br.x + br.w / 2, br.y + br.h / 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (br.hp > 1) {
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 10px Orbitron, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(br.hp), br.x + br.w / 2, br.y + br.h / 2 + 0.5);
      }
      ctx.restore();
    }

    // Powerups
    for (const pu of powerups) {
      ctx.save();
      ctx.shadowColor = pu.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = pu.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pu.x - pu.w / 2, pu.y - pu.h / 2, pu.w, pu.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pu.color;
      ctx.font = '800 9px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pu.label, pu.x, pu.y + 0.5);
      ctx.restore();
    }

    // Lasers
    ctx.save();
    ctx.fillStyle = '#fb7185';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 8;
    for (const l of lasers) {
      ctx.fillRect(l.x - 2, l.y - 8, 4, 14);
    }
    ctx.restore();

    // Paddle
    ctx.save();
    const px = paddle.x - paddle.w / 2;
    const py = paddle.y - paddle.h / 2;
    const grad = ctx.createLinearGradient(px, py, px + paddle.w, py);
    grad.addColorStop(0, laserTimer > 0 ? '#f43f5e' : '#38bdf8');
    grad.addColorStop(0.5, '#f8fafc');
    grad.addColorStop(1, laserTimer > 0 ? '#f97316' : '#818cf8');
    ctx.shadowColor = laserTimer > 0 ? 'rgba(244, 63, 94, 0.7)' : 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(px, py, paddle.w, paddle.h, 7);
    ctx.fill();
    if (laserTimer > 0) {
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(px + 6, py - 4, 4, 5);
      ctx.fillRect(px + paddle.w - 10, py - 4, 4, 5);
    }
    ctx.restore();

    // Balls + trails
    for (const b of balls) {
      for (let i = 0; i < b.trail.length; i++) {
        const tp = b.trail[i];
        const a = ((i + 1) / b.trail.length) * 0.28;
        ctx.fillStyle = `rgba(253, 224, 71, ${a})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, b.r * ((i + 1) / b.trail.length) * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x - 1.5, b.y - 1.5, b.r * 0.38, 0, Math.PI * 2);
      ctx.fill();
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
    const availW = Math.max(200, boardStage.clientWidth - 16);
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
        input.left = isPressed(14) || axX < -0.35;
        input.right = isPressed(15) || axX > 0.35;
        if (justPressed(0) || isPressed(0)) launchOrFire();
      }
    });
  }

  function tick(now) {
    const dt = Math.min(40, Math.max(0, now - lastTime));
    lastTime = now;
    pollGamepad();
    update(dt);
    render();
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

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      input.left = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      input.right = true;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      input.fire = true;
      launchOrFire();
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') input.fire = false;
  });

  // Mouse / Touch drag directly on board
  function movePaddleToClientX(clientX) {
    const rect = gameCanvas.getBoundingClientRect();
    const lx = ((clientX - rect.left) / rect.width) * LOGICAL_W;
    paddle.x = Math.max(paddle.w / 2 + 4, Math.min(LOGICAL_W - paddle.w / 2 - 4, lx));
  }

  gameCanvas.addEventListener('pointerdown', (e) => {
    if (gameState !== STATE.PLAYING) return;
    window.soundFX.unlock();
    movePaddleToClientX(e.clientX);
    launchOrFire();
  });

  gameCanvas.addEventListener('pointermove', (e) => {
    if (gameState !== STATE.PLAYING) return;
    if (e.pointerType === 'mouse' || e.buttons > 0) {
      movePaddleToClientX(e.clientX);
    }
  });

  // Touch buttons
  document.querySelectorAll('[data-action]').forEach((btn) => {
    const action = btn.dataset.action;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      btn.classList.add('is-pressed');
      if (gameState !== STATE.PLAYING) return;
      if (action === 'left') input.left = true;
      else if (action === 'right') input.right = true;
      else if (action === 'fire') {
        input.fire = true;
        launchOrFire();
      }
    });
    const rel = () => {
      btn.classList.remove('is-pressed');
      if (action === 'left') input.left = false;
      else if (action === 'right') input.right = false;
      else if (action === 'fire') input.fire = false;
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
      input.left = input.right = input.fire = false;
      gameState = STATE.PAUSED;
      updateOverlay();
    }
  });

  window.addEventListener('blur', () => {
    input.left = input.right = input.fire = false;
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

  buildStage(1);
  resetPaddleAndBall();
  updateStatsUI(false);
  updateOverlay();
  resizeCanvas();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
