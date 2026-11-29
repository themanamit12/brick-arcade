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

  const COLS = 15;
  const ROWS = 17;
  const CELL = 24;
  const LOGICAL_W = COLS * CELL; // 360
  const LOGICAL_H = ROWS * CELL; // 408
  const TANK_SIZE = 20;
  const BEST_KEY = 'tank_best';

  const TILE = { EMPTY: 0, BRICK: 1, STEEL: 2, HQ: 3 };
  const STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', GAMEOVER: 'gameover' };

  const DIRS = {
    up: { dx: 0, dy: -1, angle: 0 },
    right: { dx: 1, dy: 0, angle: Math.PI / 2 },
    down: { dx: 0, dy: 1, angle: Math.PI },
    left: { dx: -1, dy: 0, angle: -Math.PI / 2 }
  };
  const DIR_NAMES = ['up', 'right', 'down', 'left'];

  const STYLES = {
    brick: { fill: '#f97316', light: '#fdba74', dark: '#9a3412' },
    steel: { fill: '#94a3b8', light: '#e2e8f0', dark: '#475569' },
    player: { fill: '#84cc16', light: '#d9f99d', dark: '#3f6212' },
    scout: { fill: '#f43f5e', light: '#fda4af', dark: '#9f1239' },
    artillery: { fill: '#eab308', light: '#fef08a', dark: '#a16207' },
    heavy: { fill: '#a855f7', light: '#e9d5ff', dark: '#6b21a8' }
  };

  const PICKUPS = [
    { kind: 'star', label: 'STAR', color: '#fbbf24' },
    { kind: 'shield', label: 'SHIELD', color: '#38bdf8' },
    { kind: 'freeze', label: 'FREEZE', color: '#c084fc' },
    { kind: 'fortify', label: 'STEEL', color: '#94a3b8' },
    { kind: 'life', label: '+LIFE', color: '#4ade80' }
  ];

  // 4 base arena templates (15x17): .=empty, B=brick, S=steel, H=HQ
  // Top row (0..1) kept mostly clear for enemy spawn points (cols 1, 7, 13)
  // Bottom HQ at (7,16) and player spawn at (4,16)
  const MAPS = [
    [
      '...............',
      '.B.B.B...B.B.B.',
      '.B.B.B.S.B.B.B.',
      '.B.B.......B.B.',
      '.....B.B.B.....',
      '.B.S.B.B.B.S.B.',
      '.......S.......',
      '.B.B.B...B.B.B.',
      '.B...B.B.B...B.',
      '...S.......S...',
      '.B.B.B.S.B.B.B.',
      '.B.B.B...B.B.B.',
      '.....B...B.....',
      '.B.B.......B.B.',
      '.B.B..BBB..B.B.',
      '......B.B......',
      '......BHB......'
    ],
    [
      '...............',
      '...B..B.B..B...',
      '.B.B.S...S.B.B.',
      '.B...........B.',
      '...B.B.S.B.B...',
      '.S.B.......B.S.',
      '...B.B...B.B...',
      '.B.....S.....B.',
      '.B.S.B...B.S.B.',
      '.....B.B.B.....',
      '.B.B.......B.B.',
      '.B...S.B.S...B.',
      '...B.......B...',
      '.B.B.B...B.B.B.',
      '......BBB......',
      '......B.B......',
      '......BHB......'
    ],
    [
      '...............',
      '.B.S.......S.B.',
      '.B...B.B.B...B.',
      '...B.B.S.B.B...',
      '.B.B.......B.B.',
      '.B...S...S...B.',
      '...B...B...B...',
      '.S.B.B...B.B.S.',
      '.....B.S.B.....',
      '.B.B.......B.B.',
      '.B...B.B.B...B.',
      '...S.......S...',
      '.B.B.B...B.B.B.',
      '.......B.......',
      '..BB..BBB..BB..',
      '......B.B......',
      '......BHB......'
    ]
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

  const statScoreEl = document.getElementById('stat-score');
  const statBestEl = document.getElementById('stat-best');
  const statLevelEl = document.getElementById('stat-level');
  const statLivesEl = document.getElementById('stat-lives');

  initSoundControls(() => window.soundFX.shoot());
  const gpTracker = createGamepadTracker();

  let gameState = STATE.IDLE;
  let grid = [];
  let score = 0;
  let bestScore = loadBest(BEST_KEY);
  let stage = 1;
  let lives = 3;
  let totalKills = 0;
  let hqAlive = true;

  let player = null;
  let enemies = [];
  let enemyQueue = [];
  let spawnTimer = 0;
  let spawnPointIdx = 0;
  let bullets = [];
  let pickups = [];
  let particles = [];

  let starTimer = 0;
  let shieldTimer = 0;
  let freezeTimer = 0;
  let fortifyTimer = 0;
  let shakeAmp = 0;
  let lastTime = 0;

  const dirHeld = { up: false, down: false, left: false, right: false };
  const dirOrder = [];
  let fireHeld = false;

  function loadMap(stageNum) {
    const template = MAPS[(stageNum - 1) % MAPS.length];
    grid = template.map((rowStr) =>
      Array.from(rowStr, (ch) => {
        if (ch === 'B') return TILE.BRICK;
        if (ch === 'S') return TILE.STEEL;
        if (ch === 'H') return TILE.HQ;
        return TILE.EMPTY;
      })
    );
    hqAlive = true;
  }

  function setHqBunker(tileType) {
    const coords = [
      [6, 16], [6, 15], [7, 15], [8, 15], [8, 16]
    ];
    for (const [c, r] of coords) {
      if (grid[r] && grid[r][c] !== TILE.HQ) {
        grid[r][c] = tileType;
      }
    }
  }

  function resetPlayer() {
    player = {
      x: 4 * CELL + CELL / 2,
      y: 16 * CELL + CELL / 2,
      dir: 'up',
      speed: 108,
      cooldown: 0,
      trackAnim: 0
    };
    shieldTimer = 2.5;
  }

  function buildEnemyQueue(stageNum) {
    const count = Math.min(20, 8 + (stageNum - 1) * 2);
    const q = [];
    for (let i = 0; i < count; i++) {
      if (stageNum >= 2 && i % 4 === 3) q.push('heavy');
      else if (i % 3 === 1) q.push('artillery');
      else q.push('scout');
    }
    return q;
  }

  function startStage(num) {
    stage = num;
    loadMap(num);
    resetPlayer();
    enemies = [];
    bullets = [];
    pickups = [];
    enemyQueue = buildEnemyQueue(num);
    spawnTimer = 0.4;
    fortifyTimer = 0;
    freezeTimer = 0;
    spawnCallout(calloutLayer, `STAGE ${stage}`, '#a3e635', false, 34);
    updateStatsUI(false);
  }

  function startGame() {
    score = 0;
    lives = 3;
    totalKills = 0;
    starTimer = 0;
    particles = [];
    shakeAmp = 0;
    startStage(1);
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

  function updateStatsUI(animate = true) {
    statScoreEl.textContent = score.toLocaleString();
    statBestEl.textContent = bestScore.toLocaleString();
    statLevelEl.textContent = String(stage);
    statLivesEl.textContent = shieldTimer > 0 ? `${lives}+` : String(lives);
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
      overlayTitle.textContent = 'TANK BATTLE';
      overlaySubtitle.textContent = 'Destroy incoming enemy tanks, smash brick cover, and protect your HQ base!';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'DEPLOY TANK';
    } else if (gameState === STATE.PAUSED) {
      overlayBadge.textContent = 'PAUSED';
      overlayTitle.textContent = 'HOLD POSITION';
      overlaySubtitle.textContent = 'Engines idling. Ready to roll back out?';
      overlayStats.classList.add('hidden');
      btnPrimary.textContent = 'RESUME';
    } else {
      overlayBadge.textContent = hqAlive ? 'TANK LOST' : 'HQ DESTROYED';
      overlayTitle.textContent = 'GAME OVER';
      overlaySubtitle.textContent = score >= bestScore && score > 0 ? 'New Commander Record!' : 'The enemy breached your sector. Deploy again!';
      finalScoreEl.textContent = score.toLocaleString();
      finalLevelEl.textContent = String(stage);
      finalKillsEl.textContent = String(totalKills);
      overlayStats.classList.remove('hidden');
      btnPrimary.textContent = 'PLAY AGAIN';
    }
  }

  function spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 165;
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

  function canOccupy(nx, ny, ignoreEntity = null) {
    const half = TANK_SIZE / 2;
    if (nx - half < 0 || nx + half > LOGICAL_W || ny - half < 0 || ny + half > LOGICAL_H) {
      return false;
    }

    const cMin = Math.floor((nx - half) / CELL);
    const cMax = Math.floor((nx + half - 0.01) / CELL);
    const rMin = Math.floor((ny - half) / CELL);
    const rMax = Math.floor((ny + half - 0.01) / CELL);

    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (grid[r] && grid[r][c] !== TILE.EMPTY) return false;
      }
    }

    if (ignoreEntity !== player && Math.abs(nx - player.x) < TANK_SIZE - 1 && Math.abs(ny - player.y) < TANK_SIZE - 1) {
      return false;
    }
    for (const en of enemies) {
      if (en === ignoreEntity) continue;
      if (Math.abs(nx - en.x) < TANK_SIZE - 1 && Math.abs(ny - en.y) < TANK_SIZE - 1) {
        return false;
      }
    }
    return true;
  }

  function moveTank(tank, dirName, dist) {
    const prevDir = tank.dir;
    tank.dir = dirName;
    const d = DIRS[dirName];

    // Subtle corridor-centering assist when turning
    if (prevDir !== dirName) {
      if (d.dx !== 0) {
        const snapY = Math.floor(tank.y / CELL) * CELL + CELL / 2;
        if (Math.abs(tank.y - snapY) < 9) tank.y += (snapY - tank.y) * 0.65;
      } else {
        const snapX = Math.floor(tank.x / CELL) * CELL + CELL / 2;
        if (Math.abs(tank.x - snapX) < 9) tank.x += (snapX - tank.x) * 0.65;
      }
    }

    const nx = tank.x + d.dx * dist;
    const ny = tank.y + d.dy * dist;
    if (canOccupy(nx, ny, tank)) {
      tank.x = nx;
      tank.y = ny;
      tank.trackAnim += dist;
      return true;
    }

    // Also try slight nudge onto tile center if snagged on corner
    if (d.dx !== 0) {
      const snapY = Math.floor(tank.y / CELL) * CELL + CELL / 2;
      if (Math.abs(tank.y - snapY) <= 7 && canOccupy(nx, snapY, tank)) {
        tank.x = nx;
        tank.y = snapY;
        tank.trackAnim += dist;
        return true;
      }
    } else {
      const snapX = Math.floor(tank.x / CELL) * CELL + CELL / 2;
      if (Math.abs(tank.x - snapX) <= 7 && canOccupy(snapX, ny, tank)) {
        tank.x = snapX;
        tank.y = ny;
        tank.trackAnim += dist;
        return true;
      }
    }
    return false;
  }

  function fireTank(tank, isPlayer) {
    const activeOwned = bullets.filter((b) => b.isPlayer === isPlayer).length;
    const maxBullets = isPlayer ? (starTimer > 0 ? 3 : 2) : 1;
    if (activeOwned >= maxBullets) return false;

    const d = DIRS[tank.dir];
    const spd = isPlayer ? (starTimer > 0 ? 340 : 275) : (tank.type === 'artillery' ? 245 : 205);
    bullets.push({
      x: tank.x + d.dx * 12,
      y: tank.y + d.dy * 12,
      vx: d.dx * spd,
      vy: d.dy * spd,
      isPlayer,
      power: isPlayer && starTimer > 0 ? 2 : 1
    });

    if (isPlayer) {
      window.soundFX.shoot();
      haptic(8);
    }
    return true;
  }

  function spawnEnemy() {
    if (!enemyQueue.length || enemies.length >= 4) return;
    const spawnCols = [1, 7, 13];
    const col = spawnCols[spawnPointIdx % spawnCols.length];
    spawnPointIdx++;
    const sx = col * CELL + CELL / 2;
    const sy = 0 * CELL + CELL / 2;
    if (!canOccupy(sx, sy, null)) return;

    const type = enemyQueue.shift();
    const isDrop = Math.random() < 0.25;
    enemies.push({
      type,
      x: sx,
      y: sy,
      dir: 'down',
      speed: type === 'scout' ? 88 + stage * 3 : type === 'artillery' ? 70 + stage * 2 : 56 + stage * 2,
      hp: type === 'heavy' ? (stage >= 4 ? 3 : 2) : 1,
      maxHp: type === 'heavy' ? (stage >= 4 ? 3 : 2) : 1,
      style: STYLES[type],
      shootTimer: 0.7 + Math.random() * 1.4,
      turnTimer: 0.8 + Math.random() * 1.4,
      trackAnim: 0,
      hitFlash: 0,
      isDrop
    });
  }

  function applyPickup(pk) {
    window.soundFX.powerup();
    haptic(18);
    spawnCallout(calloutLayer, pk.label, pk.color, false, 40);
    score += 50;

    if (pk.kind === 'star') starTimer = 10;
    else if (pk.kind === 'shield') shieldTimer = 8;
    else if (pk.kind === 'freeze') freezeTimer = 6;
    else if (pk.kind === 'fortify') {
      fortifyTimer = 12;
      setHqBunker(TILE.STEEL);
    } else if (pk.kind === 'life') {
      lives = Math.min(5, lives + 1);
    }

    if (score > bestScore) {
      bestScore = score;
      saveBest(BEST_KEY, bestScore);
    }
    updateStatsUI(true);
  }

  function hitPlayer() {
    if (shieldTimer > 0) {
      spawnParticles(player.x, player.y, '#38bdf8', 10);
      window.soundFX.wallBounce();
      return;
    }

    lives--;
    starTimer = 0;
    shakeAmp = 10;
    spawnParticles(player.x, player.y, '#84cc16', 24);
    window.soundFX.crash();
    haptic([40, 30, 60]);
    rumbleGamepad(220, 0.45, 0.85);

    if (lives <= 0) {
      gameState = STATE.GAMEOVER;
      updateStatsUI(false);
      updateOverlay();
      return;
    }

    spawnCallout(calloutLayer, 'TANK HIT!', '#f43f5e', false, 44);
    resetPlayer();
    updateStatsUI(false);
  }

  function destroyHQ() {
    if (!hqAlive) return;
    hqAlive = false;
    grid[16][7] = TILE.EMPTY;
    shakeAmp = 14;
    spawnParticles(7.5 * CELL, 16.5 * CELL, '#fbbf24', 36);
    window.soundFX.crash();
    haptic([60, 40, 80]);
    rumbleGamepad(300, 0.6, 1.0);
    gameState = STATE.GAMEOVER;
    updateStatsUI(false);
    updateOverlay();
  }

  function getActiveInputDir() {
    for (let i = dirOrder.length - 1; i >= 0; i--) {
      if (dirHeld[dirOrder[i]]) return dirOrder[i];
    }
    return null;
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
      p.vx *= 0.93;
      p.vy *= 0.93;
      if (p.age >= p.life) particles.splice(i, 1);
    }

    if (gameState !== STATE.PLAYING) return;

    if (starTimer > 0) starTimer -= dt;
    if (shieldTimer > 0) {
      shieldTimer -= dt;
      if (shieldTimer <= 0) updateStatsUI(false);
    }
    if (freezeTimer > 0) freezeTimer -= dt;
    if (fortifyTimer > 0) {
      fortifyTimer -= dt;
      if (fortifyTimer <= 0) setHqBunker(TILE.BRICK);
    }

    // Player movement & fire
    if (player.cooldown > 0) player.cooldown -= dt;
    const moveDir = getActiveInputDir();
    if (moveDir) {
      moveTank(player, moveDir, player.speed * dt);
    }
    if (fireHeld && player.cooldown <= 0) {
      if (fireTank(player, true)) {
        player.cooldown = starTimer > 0 ? 0.18 : 0.34;
      }
    }

    // Spawn enemies
    if (enemyQueue.length > 0 && enemies.length < 4) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnEnemy();
        spawnTimer = Math.max(1.2, 2.4 - stage * 0.12);
      }
    }

    // Update enemies
    if (freezeTimer <= 0) {
      for (const en of enemies) {
        if (en.hitFlash > 0) en.hitFlash -= dt;
        en.turnTimer -= dt;
        const moved = moveTank(en, en.dir, en.speed * dt);

        if (!moved || en.turnTimer <= 0) {
          en.turnTimer = 0.7 + Math.random() * 1.5;
          // Bias downward toward HQ when picking a new direction
          const choices = Math.random() < 0.42 ? ['down', 'left', 'right', 'down'] : DIR_NAMES;
          en.dir = choices[Math.floor(Math.random() * choices.length)];
        }

        en.shootTimer -= dt;
        if (en.shootTimer <= 0) {
          en.shootTimer = en.type === 'artillery' ? 0.9 + Math.random() * 0.9 : 1.3 + Math.random() * 1.5;
          fireTank(en, false);
        }
      }
    } else {
      for (const en of enemies) {
        if (en.hitFlash > 0) en.hitFlash -= dt;
      }
    }

    // Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.ttl -= dt;
      if (pk.ttl <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      if (Math.abs(pk.x - player.x) < 20 && Math.abs(pk.y - player.y) < 20) {
        applyPickup(pk);
        pickups.splice(i, 1);
      }
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < 0 || b.x > LOGICAL_W || b.y < 0 || b.y > LOGICAL_H) {
        bullets.splice(i, 1);
        continue;
      }

      // Bullet vs Bullet
      let destroyed = false;
      for (let j = i - 1; j >= 0; j--) {
        const b2 = bullets[j];
        if (b2.isPlayer !== b.isPlayer && Math.hypot(b.x - b2.x, b.y - b2.y) < 8) {
          spawnParticles(b.x, b.y, '#fde047', 6);
          bullets.splice(i, 1);
          bullets.splice(j, 1);
          i--;
          destroyed = true;
          break;
        }
      }
      if (destroyed) continue;

      // Bullet vs Map Tile
      const col = Math.floor(b.x / CELL);
      const row = Math.floor(b.y / CELL);
      if (grid[row] && grid[row][col] !== undefined && grid[row][col] !== TILE.EMPTY) {
        const t = grid[row][col];
        if (t === TILE.BRICK) {
          grid[row][col] = TILE.EMPTY;
          spawnParticles(col * CELL + CELL / 2, row * CELL + CELL / 2, STYLES.brick.fill, 8);
          window.soundFX.brickBreak(1);
        } else if (t === TILE.STEEL) {
          if (b.power >= 2) {
            grid[row][col] = TILE.EMPTY;
            spawnParticles(col * CELL + CELL / 2, row * CELL + CELL / 2, STYLES.steel.fill, 10);
            window.soundFX.brickBreak(2);
          } else {
            spawnParticles(b.x, b.y, '#e2e8f0', 5);
            window.soundFX.brickHit();
          }
        } else if (t === TILE.HQ) {
          bullets.splice(i, 1);
          destroyHQ();
          return;
        }
        bullets.splice(i, 1);
        continue;
      }

      // Bullet vs Tanks
      if (b.isPlayer) {
        for (let ei = enemies.length - 1; ei >= 0; ei--) {
          const en = enemies[ei];
          if (Math.abs(b.x - en.x) < 12 && Math.abs(b.y - en.y) < 12) {
            bullets.splice(i, 1);
            en.hp -= b.power;
            en.hitFlash = 0.1;
            if (en.hp <= 0) {
              enemies.splice(ei, 1);
              totalKills++;
              const pts = en.type === 'heavy' ? 200 : en.type === 'artillery' ? 120 : 80;
              score += pts;
              spawnParticles(en.x, en.y, en.style.fill, 18);
              window.soundFX.explode();
              rumbleGamepad(110, 0.3, 0.55);

              if (en.isDrop) {
                const def = PICKUPS[Math.floor(Math.random() * PICKUPS.length)];
                pickups.push({ x: en.x, y: en.y, ttl: 10, ...def });
              }

              if (score > bestScore) {
                bestScore = score;
                saveBest(BEST_KEY, bestScore);
              }
              updateStatsUI(true);
            } else {
              window.soundFX.enemyHit();
              spawnParticles(b.x, b.y, '#f8fafc', 5);
            }
            destroyed = true;
            break;
          }
        }
        if (destroyed) continue;
      } else {
        if (Math.abs(b.x - player.x) < 11 && Math.abs(b.y - player.y) < 11) {
          bullets.splice(i, 1);
          hitPlayer();
          if (gameState !== STATE.PLAYING) return;
          continue;
        }
      }
    }

    // Stage clear
    if (enemies.length === 0 && enemyQueue.length === 0) {
      score += 200 * stage;
      if (score > bestScore) {
        bestScore = score;
        saveBest(BEST_KEY, bestScore);
      }
      boardFrame.classList.add('level-flash');
      setTimeout(() => boardFrame.classList.remove('level-flash'), 450);
      window.soundFX.levelUp();
      startStage(stage + 1);
    }
  }

  function drawTankSprite(tank, style, isFlashing = false) {
    ctx.save();
    ctx.translate(tank.x, tank.y);
    ctx.rotate(DIRS[tank.dir].angle);

    const s = isFlashing ? { fill: '#ffffff', light: '#ffffff', dark: '#cbd5e1' } : style;
    ctx.shadowColor = s.fill;
    ctx.shadowBlur = 9;

    // Left & right treads (tread ticks animate as tank drives)
    const treadOff = Math.floor(tank.trackAnim / 4) % 2;
    ctx.fillStyle = s.dark;
    ctx.beginPath();
    ctx.roundRect(-10, -9, 5, 18, 1.5);
    ctx.roundRect(5, -9, 5, 18, 1.5);
    ctx.fill();

    ctx.fillStyle = s.light;
    ctx.globalAlpha = 0.45;
    for (let y = -7 + treadOff * 2; y <= 6; y += 4) {
      ctx.fillRect(-9.5, y, 4, 1.5);
      ctx.fillRect(5.5, y, 4, 1.5);
    }
    ctx.globalAlpha = 1;

    // Hull
    ctx.fillStyle = s.fill;
    ctx.beginPath();
    ctx.roundRect(-6, -7, 12, 14, 2);
    ctx.fill();

    // Turret + Cannon barrel
    ctx.fillStyle = s.light;
    ctx.beginPath();
    ctx.roundRect(-3.5, -3.5, 7, 7, 2);
    ctx.fill();
    ctx.fillRect(-1.5, -12, 3, 9);

    ctx.restore();
  }

  function render(now) {
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (shakeAmp > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp * 0.6);
    }

    // Arena floor
    ctx.fillStyle = '#090d18';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    for (let c = 1; c < COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * CELL + 0.5, 0);
      ctx.lineTo(c * CELL + 0.5, LOGICAL_H);
      ctx.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * CELL + 0.5);
      ctx.lineTo(LOGICAL_W, r * CELL + 0.5);
      ctx.stroke();
    }

    // Map tiles
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = grid[r][c];
        if (t === TILE.BRICK) {
          drawBrickCell(ctx, c * CELL, r * CELL, CELL, STYLES.brick, 1);
        } else if (t === TILE.STEEL) {
          drawBrickCell(ctx, c * CELL, r * CELL, CELL, STYLES.steel, 1);
        } else if (t === TILE.HQ) {
          const hx = c * CELL + CELL / 2;
          const hy = r * CELL + CELL / 2;
          ctx.save();
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 12;
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(c * CELL + 2, r * CELL + 2, CELL - 4, CELL - 4, 4);
          ctx.fill();
          ctx.stroke();
          // Eagle star emblem
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(hx, hy - 6);
          ctx.lineTo(hx + 6, hy + 2);
          ctx.lineTo(hx + 2, hy + 2);
          ctx.lineTo(hx + 4, hy + 6);
          ctx.lineTo(hx - 4, hy + 6);
          ctx.lineTo(hx - 2, hy + 2);
          ctx.lineTo(hx - 6, hy + 2);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Remaining enemies badge inside top-right corner
    const rem = enemies.length + enemyQueue.length;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 10, 18, 0.72)';
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_W - 86, 5, 80, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bef264';
    ctx.font = '700 9px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`FOES: ${rem}`, LOGICAL_W - 46, 14.5);
    ctx.restore();

    // Pickups
    for (const pk of pickups) {
      if (pk.ttl < 2.5 && Math.floor(now / 120) % 2 === 0) continue;
      ctx.save();
      ctx.shadowColor = pk.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = pk.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pk.x - 16, pk.y - 8, 32, 16, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pk.color;
      ctx.font = '800 7.5px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pk.label, pk.x, pk.y + 0.5);
      ctx.restore();
    }

    // Enemy tanks
    for (const en of enemies) {
      const pulseDrop = en.isDrop && Math.floor(now / 180) % 2 === 0;
      const st = pulseDrop ? { fill: '#ec4899', light: '#fbcfe8', dark: '#9d174d' } : en.style;
      drawTankSprite(en, st, en.hitFlash > 0);
      if (freezeTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(en.x - 11, en.y - 11, 22, 22);
        ctx.restore();
      }
    }

    // Player tank
    if (player) {
      drawTankSprite(player, STYLES.player, false);
      if (shieldTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Shells
    ctx.save();
    for (const b of bullets) {
      ctx.fillStyle = b.isPlayer ? '#fde047' : '#fb7185';
      ctx.shadowColor = b.isPlayer ? '#fde047' : '#f43f5e';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.power >= 2 ? 3.8 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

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
    const availH = Math.max(240, boardStage.clientHeight - 16);
    scaleFactor = Math.min(availW / LOGICAL_W, availH / LOGICAL_H);
    const cssW = Math.floor(LOGICAL_W * scaleFactor);
    const cssH = Math.floor(LOGICAL_H * scaleFactor);
    scaleFactor = cssW / LOGICAL_W;
    ctx = initDprCanvas(gameCanvas, cssW, cssH);
  }

  function setDir(dir, active) {
    dirHeld[dir] = active;
    const idx = dirOrder.indexOf(dir);
    if (active && idx === -1) dirOrder.push(dir);
    else if (!active && idx !== -1) dirOrder.splice(idx, 1);
  }

  function clearInputs() {
    DIR_NAMES.forEach((d) => setDir(d, false));
    fireHeld = false;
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
        const wantUp = isPressed(12) || axY < -0.45;
        const wantDown = isPressed(13) || axY > 0.45;
        const wantLeft = isPressed(14) || axX < -0.45;
        const wantRight = isPressed(15) || axX > 0.45;

        setDir('up', wantUp && !wantDown && Math.abs(axY) >= Math.abs(axX) || isPressed(12));
        setDir('down', wantDown && !wantUp && Math.abs(axY) >= Math.abs(axX) || isPressed(13));
        setDir('left', wantLeft && !wantRight && Math.abs(axX) > Math.abs(axY) || isPressed(14));
        setDir('right', wantRight && !wantLeft && Math.abs(axX) > Math.abs(axY) || isPressed(15));
        fireHeld = isPressed(0) || isPressed(2);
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
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        setDir('up', true);
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        setDir('down', true);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        setDir('left', true);
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        setDir('right', true);
        break;
      case 'Space':
      case 'KeyZ':
        e.preventDefault();
        fireHeld = true;
        break;
    }
  });

  document.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowUp':
      case 'KeyW':
        setDir('up', false);
        break;
      case 'ArrowDown':
      case 'KeyS':
        setDir('down', false);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        setDir('left', false);
        break;
      case 'ArrowRight':
      case 'KeyD':
        setDir('right', false);
        break;
      case 'Space':
      case 'KeyZ':
        fireHeld = false;
        break;
    }
  });

  // Touch D-Pad
  document.querySelectorAll('[data-dir]').forEach((btn) => {
    const dir = btn.dataset.dir;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      btn.classList.add('is-pressed');
      if (gameState === STATE.PLAYING) setDir(dir, true);
    });
    const rel = () => {
      btn.classList.remove('is-pressed');
      setDir(dir, false);
    };
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
  });

  // Touch Fire button
  document.querySelectorAll('[data-action="fire"]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.soundFX.unlock();
      btn.classList.add('is-pressed');
      if (gameState === STATE.PLAYING) fireHeld = true;
    });
    const rel = () => {
      btn.classList.remove('is-pressed');
      fireHeld = false;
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
      clearInputs();
      gameState = STATE.PAUSED;
      updateOverlay();
    }
  });

  window.addEventListener('blur', clearInputs);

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

  loadMap(1);
  resetPlayer();
  updateStatsUI(false);
  updateOverlay();
  resizeCanvas();
  lastTime = performance.now();
  requestAnimationFrame(tick);
})();
