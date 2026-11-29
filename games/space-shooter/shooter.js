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

  const LOGICAL_W = 360;
  const LOGICAL_H = 540;
  const BEST_KEY = 'shooter_best';

  const STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', GAMEOVER: 'gameover' };

  const SHIP_STYLE = { fill: '#06b6d4', light: '#a5f3fc', dark: '#0e7490' };
  const ENEMY_STYLES = {
    scout: { fill: '#a855f7', light: '#e9d5ff', dark: '#6b21a8' },
    zigzag: { fill: '#eab308', light: '#fef08a', dark: '#a16207' },
    tank: { fill: '#f43f5e', light: '#fda4af', dark: '#9f1239' },
    boss: { fill: '#ec4899', light: '#fbcfe8', dark: '#831843' }
  };

  // Brick pixel masks
  const SHIP_MASK = [
    [0, 1, 0],
    [1, 1, 1],
    [1, 0, 1]
  ];
  const ALIEN_MASK = [
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 0]
  ];
  const BOSS_MASK = [
    [1, 0, 1, 0, 1],
    [1, 1, 1, 1, 1],
    [0, 1, 1, 1, 0],
    [1, 0, 1, 0, 1]
  ];

  const POWERUPS = [
    { kind: 'spread', label: 'SPREAD', color: '#c084fc' },
    { kind: 'rapid', label: 'RAPID', color: '#fbbf24' },
    { kind: 'shield', label: 'SHIELD', color: '#38bdf8' },
    { kind: 'life', label: '+LIFE', color: '#4ade80' }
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
  const finalKillsEl = document.getElementById('final-kills');
  const btnPrimary = document.getElementById('btn-primary-action');
  const btnPause = document.getElementById('btn-pause');
  const btnTouchAuto = document.getElementById('btn-touch-auto');

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLevelEl = document.getElementById('stat-level');
  const statLivesEl = document.getElementById('stat-lives');

  initSoundControls(() => window.soundFX.shoot());
  const gpTracker = createGamepadTracker();

  let gameState = STATE.IDLE;
  let autoFire = true;
  let score = 0;
  let bestScore = loadBest(BEST_KEY);
  let wave = 1;
  let lives = 3;
  let kills = 0;

  let player = { x: LOGICAL_W / 2, y: LOGICAL_H - 54 };
  let hasShield = false;
  let invulnTimer = 0;
  let spreadTimer = 0;
  let rapidTimer = 0;
  let fireCooldown = 0;

  let stars = Array.from({ length: 48 }, () => ({
    x: Math.random() * LOGICAL_W,
    y: Math.random() * LOGICAL_H,
    spd: 22 + Math.random() * 68,
    sz: 1 + Math.random() * 1.8,
    a: 0.25 + Math.random() * 0.55
  }));

  let bullets = [];
  let enemyBullets = [];
  let enemies = [];
  let powerups = [];
  let particles = [];
  let shakeAmp = 0;
  let waveBannerTimer = 0;
  let lastTime = 0;

  const input = { left: false, right: false, up: false, down: false, fire: false };

  function setAutoFire(val) {
    autoFire = Boolean(val);
    document.querySelectorAll('[data-autofire]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.autofire === 'on') === autoFire);
    });
    if (btnTouchAuto) {
      btnTouchAuto.textContent = autoFire ? 'AUTO: ON' : 'AUTO: OFF';
      btnTouchAuto.classList.toggle('is-pressed', autoFire);
    }
  }

  document.querySelectorAll('[data-autofire]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.soundFX.unlock();
      window.soundFX.turn();
      setAutoFire(btn.dataset.autofire === 'on');
    });
  });

  if (btnTouchAuto) {
    btnTouchAuto.addEventListener('click', () => {
      window.soundFX.unlock();
      window.soundFX.turn();
      setAutoFire(!autoFire);
    });
  }

  function drawMask(cx, cy, mask, cellSz, style, alpha = 1) {
    const rows = mask.length;
    const cols = mask[0].length;
    const ox = cx - (cols * cellSz) / 2;
    const oy = cy - (rows * cellSz) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!mask[r][c]) continue;
        drawBrickCell(ctx, ox + c * cellSz, oy + r * cellSz, cellSz, style, alpha);
      }
    }
  }

  function spawnWave(num) {
    enemies = [];
    const isBoss = num % 4 === 0;

    if (isBoss) {
      const hp = 24 + num * 4;
      enemies.push({
        type: 'boss',
        x: LOGICAL_W / 2,
        y: 78,
        vx: 78 + num * 4,
        vy: 0,
        hp,
        maxHp: hp,
        cellSz: 15,
        mask: BOSS_MASK,
        style: ENEMY_STYLES.boss,
        shootTimer: 0.9,
        hitFlash: 0,
        phase: 0
      });
      spawnCallout(calloutLayer, `BOSS WAVE ${num}!`, '#ec4899', false, 34);
      return;
    }

    const cols = Math.min(7, 5 + Math.floor((num - 1) / 2));
    const rows = Math.min(4, 2 + Math.floor(num / 2));
    const spacingX = (LOGICAL_W - 76) / Math.max(1, cols - 1);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let type = 'scout';
        let hp = 1;
        if (r === 0 && num >= 2) {
          type = 'tank';
          hp = num >= 5 ? 3 : 2;
        } else if (r === 1 && num >= 3 && c % 2 === 1) {
          type = 'zigzag';
          hp = 1;
        }

        enemies.push({
          type,
          x: 38 + c * spacingX,
          y: 54 + r * 42,
          baseX: 38 + c * spacingX,
          vx: (34 + num * 6) * (r % 2 === 0 ? 1 : -1),
          vy: 12 + num * 1.8,
          hp,
          maxHp: hp,
          cellSz: 10,
          mask: ALIEN_MASK,
          style: ENEMY_STYLES[type],
          shootTimer: 1.2 + Math.random() * 2.8,
          hitFlash: 0,
          phase: c * 0.6 + r
        });
      }
    }
    spawnCallout(calloutLayer, `WAVE ${num}`, '#c084fc', false, 34);
  }

  function startGame() {
    score = 0;
    wave = 1;
    lives = 3;
    kills = 0;
    player = { x: LOGICAL_W / 2, y: LOGICAL_H - 54 };
    hasShield = false;
    invulnTimer = 0;
    spreadTimer = 0;
    rapidTimer = 0;
    fireCooldown = 0;
    bullets = [];
    enemyBullets = [];
    powerups = [];
    particles = [];
    shakeAmp = 0;
    spawnWave(1);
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

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLevelEl.textContent = String(wave);
    statLivesEl.textContent = hasShield ? `${lives}+` : String(lives);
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
      overlayTitle.textContent = 'SPACE SHOOTER';
      overlaySubtitle.textContent = 'Blast brick alien squadrons, grab spread & rapid lasers, and crush boss ships.';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'LAUNCH MISSION';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'HOLD FIRE';
      overlaySubtitle.textContent = 'Starfighter on standby. Ready to engage?';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'RESUME';
    } else {
      overlayBadge.textContent = 'SHIP DESTROYED';
      overlayTitle.textContent = 'GAME OVER';
      overlaySubtitle.textContent = score >= bestScore && score > 0 ? 'New Galactic Record!' : 'The fleet broke through! Launch again.';
      finalScoreEl.textContent = score.toLocaleString();
      finalLevelEl.textContent = String(wave);
      finalKillsEl.textContent = String(kills);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'PLAY AGAIN';
    }
  }

  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 180;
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

  function firePlayerLaser() {
    if (fireCooldown > 0) return;
    fireCooldown = rapidTimer > 0 ? 0.11 : 0.21;
    const muzzleY = player.y - 20;

    if (spreadTimer > 0) {
      bullets.push({ x: player.x, y: muzzleY, vx: 0, vy: -520 });
      bullets.push({ x: player.x - 8, y: muzzleY + 4, vx: -115, vy: -500 });
      bullets.push({ x: player.x + 8, y: muzzleY + 4, vx: 115, vy: -500 });
    } else {
      bullets.push({ x: player.x, y: muzzleY, vx: 0, vy: -520 });
    }
    window.soundFX.shoot();
  }

  function damagePlayer() {
    if (invulnTimer > 0) return;
    shakeAmp = 11;

    if (hasShield) {
      hasShield = false;
      invulnTimer = 1.1;
      spawnParticles(player.x, player.y, '#38bdf8', 18);
      window.soundFX.explode();
      haptic(22);
      rumbleGamepad(140, 0.3, 0.6);
      spawnCallout(calloutLayer, 'SHIELD HIT!', '#38bdf8', false, 44);
      updateStatsUI(false);
      return;
    }

    lives--;
    invulnTimer = 1.6;
    spreadTimer = 0;
    rapidTimer = 0;
    spawnParticles(player.x, player.y, '#f43f5e', 24);
    window.soundFX.crash();
    haptic([40, 30, 60]);
    rumbleGamepad(220, 0.45, 0.85);
    spawnCallout(calloutLayer, lives > 0 ? 'HULL HIT!' : 'DESTROYED!', '#f43f5e', false, 44);

    if (lives <= 0) {
      gameState = STATE.GAMEOVER;
      updateStatsUI(false);
      updateOverlay();
      return;
    }
    updateStatsUI(false);
  }

  function applyPowerup(pu) {
    window.soundFX.powerup();
    haptic(16);
    spawnCallout(calloutLayer, pu.label, pu.color, false, 42);
    score += 40;
    if (pu.kind === 'spread') spreadTimer = 9;
    else if (pu.kind === 'rapid') rapidTimer = 8;
    else if (pu.kind === 'shield') hasShield = true;
    else if (pu.kind === 'life') lives = Math.min(5, lives + 1);

    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    updateStatsUI(true);
  }

  function update(dtMs) {
    const dt = dtMs / 1000;
    if (shakeAmp > 0.1) shakeAmp *= 0.86;
    else shakeAmp = 0;

    // Starfield scrolls continuously
    for (const s of stars) {
      s.y += s.spd * dt;
      if (s.y > LOGICAL_H) {
        s.y = -4;
        s.x = Math.random() * LOGICAL_W;
      }
    }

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
    if (spreadTimer > 0) spreadTimer -= dt;
    if (rapidTimer > 0) rapidTimer -= dt;
    if (fireCooldown > 0) fireCooldown -= dt;
    if (waveBannerTimer > 0) waveBannerTimer -= dt;

    // Player flight
    const moveSpd = 270;
    if (input.left && !input.right) player.x -= moveSpd * dt;
    else if (input.right && !input.left) player.x += moveSpd * dt;
    if (input.up && !input.down) player.y -= moveSpd * 0.75 * dt;
    else if (input.down && !input.up) player.y += moveSpd * 0.75 * dt;

    player.x = Math.max(22, Math.min(LOGICAL_W - 22, player.x));
    player.y = Math.max(LOGICAL_H * 0.55, Math.min(LOGICAL_H - 30, player.y));

    if (autoFire || input.fire) {
      firePlayerLaser();
    }

    // Player bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -16 || b.x < -16 || b.x > LOGICAL_W + 16) {
        bullets.splice(i, 1);
        continue;
      }

      for (let j = enemies.length - 1; j >= 0; j--) {
        const en = enemies[j];
        const hw = (en.mask[0].length * en.cellSz) / 2 + 3;
        const hh = (en.mask.length * en.cellSz) / 2 + 3;
        if (Math.abs(b.x - en.x) <= hw && Math.abs(b.y - en.y) <= hh) {
          bullets.splice(i, 1);
          en.hp--;
          en.hitFlash = 0.09;

          if (en.hp <= 0) {
            enemies.splice(j, 1);
            kills++;
            const pts = en.type === 'boss' ? 400 + wave * 50 : en.type === 'tank' ? 60 : en.type === 'zigzag' ? 40 : 25;
            score += pts;
            spawnParticles(en.x, en.y, en.style.fill, en.type === 'boss' ? 36 : 14);
            window.soundFX.explode();
            if (en.type === 'boss') {
              shakeAmp = 10;
              rumbleGamepad(200, 0.45, 0.8);
              spawnCallout(calloutLayer, `BOSS DOWN +${pts}!`, '#fbbf24', false, 36);
            }

            const dropChance = en.type === 'boss' ? 1.0 : 0.14;
            if (Math.random() < dropChance) {
              const pDef = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
              powerups.push({ x: en.x, y: en.y, vy: 110, w: 50, h: 16, ...pDef });
            }

            if (score > bestScore) {
              bestScore = score;
              saveBest(BEST_KEY, bestScore);
            }
            updateStatsUI(true);
          } else {
            window.soundFX.enemyHit();
            spawnParticles(b.x, b.y, '#f8fafc', 4);
          }
          break;
        }
      }
    }

    // Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      pu.y += pu.vy * dt;
      if (Math.abs(pu.x - player.x) < 28 && Math.abs(pu.y - player.y) < 24) {
        applyPowerup(pu);
        powerups.splice(i, 1);
        continue;
      }
      if (pu.y > LOGICAL_H + 20) powerups.splice(i, 1);
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const en = enemies[i];
      if (en.hitFlash > 0) en.hitFlash -= dt;
      en.phase += dt * 3;

      if (en.type === 'boss') {
        en.x += en.vx * dt;
        if (en.x < 48 || en.x > LOGICAL_W - 48) {
          en.vx = -en.vx;
          en.x = Math.max(48, Math.min(LOGICAL_W - 48, en.x));
        }
        en.shootTimer -= dt;
        if (en.shootTimer <= 0) {
          en.shootTimer = Math.max(0.55, 1.25 - wave * 0.04);
          [-90, 0, 90].forEach((vx) => {
            enemyBullets.push({ x: en.x, y: en.y + 24, vx, vy: 210 + wave * 6 });
          });
        }
      } else {
        en.y += en.vy * dt;
        if (en.type === 'zigzag') {
          en.x = en.baseX + Math.sin(en.phase) * 34;
        } else {
          en.x += en.vx * dt;
          if (en.x < 24 || en.x > LOGICAL_W - 24) {
            en.vx = -en.vx;
            en.x = Math.max(24, Math.min(LOGICAL_W - 24, en.x));
          }
        }

        en.shootTimer -= dt;
        if (en.shootTimer <= 0) {
          en.shootTimer = Math.max(1.2, 3.4 - wave * 0.12) + Math.random() * 1.5;
          enemyBullets.push({ x: en.x, y: en.y + 14, vx: 0, vy: 185 + wave * 8 });
        }

        // Collision with player
        if (Math.abs(en.x - player.x) < 28 && Math.abs(en.y - player.y) < 28) {
          enemies.splice(i, 1);
          spawnParticles(en.x, en.y, en.style.fill, 14);
          damagePlayer();
          if (gameState !== STATE.PLAYING) return;
          continue;
        }

        if (en.y > LOGICAL_H + 28) {
          enemies.splice(i, 1);
        }
      }
    }

    // Enemy bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (eb.y > LOGICAL_H + 16 || eb.x < -16 || eb.x > LOGICAL_W + 16) {
        enemyBullets.splice(i, 1);
        continue;
      }
      if (Math.abs(eb.x - player.x) < 16 && Math.abs(eb.y - player.y) < 16) {
        enemyBullets.splice(i, 1);
        damagePlayer();
        if (gameState !== STATE.PLAYING) return;
      }
    }

    // Next wave
    if (enemies.length === 0 && waveBannerTimer <= 0) {
      wave++;
      boardFrame.classList.add('level-flash');
      setTimeout(() => boardFrame.classList.remove('level-flash'), 420);
      window.soundFX.levelUp();
      spawnWave(wave);
      updateStatsUI(false);
    }
  }

  function render(now) {
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (shakeAmp > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp * 0.6);
    }

    // Deep space background
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Scrolling starfield
    for (const s of stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${s.a})`;
      ctx.fillRect(s.x, s.y, s.sz, s.sz);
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

    // Player bullets
    ctx.save();
    ctx.fillStyle = spreadTimer > 0 ? '#e879f9' : '#38bdf8';
    ctx.shadowColor = spreadTimer > 0 ? '#c084fc' : '#38bdf8';
    ctx.shadowBlur = 8;
    for (const b of bullets) {
      ctx.fillRect(b.x - 2, b.y - 7, 4, 13);
    }
    ctx.restore();

    // Enemy bullets
    ctx.save();
    ctx.fillStyle = '#fb7185';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 8;
    for (const eb of enemyBullets) {
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Enemies
    for (const en of enemies) {
      ctx.save();
      ctx.shadowColor = en.style.fill;
      ctx.shadowBlur = en.type === 'boss' ? 16 : 9;
      const drawStyle = en.hitFlash > 0 ? { fill: '#ffffff', light: '#ffffff', dark: '#cbd5e1' } : en.style;
      drawMask(en.x, en.y, en.mask, en.cellSz, drawStyle, 1);

      if (en.type === 'boss') {
        const barW = 100;
        const pct = Math.max(0, en.hp / en.maxHp);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(en.x - barW / 2, en.y - 42, barW, 6);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(en.x - barW / 2, en.y - 42, barW * pct, 6);
      }
      ctx.restore();
    }

    // Player ship
    const blinkHide = invulnTimer > 0 && Math.floor(now / 80) % 2 === 0;
    if (!blinkHide) {
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      drawMask(player.x, player.y, SHIP_MASK, 11, SHIP_STYLE, 1);
      // Thruster glow
      ctx.fillStyle = Math.random() < 0.5 ? '#fde047' : '#38bdf8';
      ctx.fillRect(player.x - 3, player.y + 16, 6, 5 + Math.random() * 5);
      ctx.restore();
    }

    if (hasShield) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.82)';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 24, 0, Math.PI * 2);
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
        const axY = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
        input.left = isPressed(14) || axX < -0.35;
        input.right = isPressed(15) || axX > 0.35;
        input.up = isPressed(12) || axY < -0.35;
        input.down = isPressed(13) || axY > 0.35;
        input.fire = isPressed(0) || isPressed(2);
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

    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        input.left = true;
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        input.right = true;
        break;
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        input.up = true;
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        input.down = true;
        break;
      case 'Space':
      case 'KeyZ':
        e.preventDefault();
        input.fire = true;
        break;
      case 'KeyF':
        e.preventDefault();
        setAutoFire(!autoFire);
        window.soundFX.turn();
        break;
    }
  });

  document.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        input.left = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        input.right = false;
        break;
      case 'ArrowUp':
      case 'KeyW':
        input.up = false;
        break;
      case 'ArrowDown':
      case 'KeyS':
        input.down = false;
        break;
      case 'Space':
      case 'KeyZ':
        input.fire = false;
        break;
    }
  });

  // Direct canvas touch/drag ship steering
  let drag = null;
  gameCanvas.addEventListener('pointerdown', (e) => {
    if (gameState !== STATE.PLAYING) return;
    e.preventDefault();
    window.soundFX.unlock();
    drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    input.fire = true;
  });

  gameCanvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || gameState !== STATE.PLAYING) return;
    const rect = gameCanvas.getBoundingClientRect();
    const dx = ((e.clientX - drag.lastX) / rect.width) * LOGICAL_W;
    const dy = ((e.clientY - drag.lastY) / rect.height) * LOGICAL_H;
    player.x = Math.max(22, Math.min(LOGICAL_W - 22, player.x + dx));
    player.y = Math.max(LOGICAL_H * 0.55, Math.min(LOGICAL_H - 30, player.y + dy));
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  });

  const endDrag = (e) => {
    if (drag && e.pointerId === drag.id) {
      drag = null;
      input.fire = false;
    }
  };
  gameCanvas.addEventListener('pointerup', endDrag);
  gameCanvas.addEventListener('pointercancel', endDrag);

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
      else if (action === 'fire') input.fire = true;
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
      input.left = input.right = input.up = input.down = input.fire = false;
      gameState = STATE.PAUSED;
      updateOverlay();
    }
  });

  window.addEventListener('blur', () => {
    input.left = input.right = input.up = input.down = input.fire = false;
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

  setAutoFire(true);
  spawnWave(1);
  updateStatsUI(false);
  updateOverlay();
  resizeCanvas();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
