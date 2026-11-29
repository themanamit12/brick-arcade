(() => {
  'use strict';

  const { loadBest, initSoundControls, createGamepadTracker } = window.ArcadeShell;

  initSoundControls(() => window.soundFX.rotate());

  const tiles = Array.from(document.querySelectorAll('.game-tile'));
  const totalScoreEl = document.getElementById('hub-total-score');

  let totalBest = 0;
  tiles.forEach((tile) => {
    const key = tile.dataset.bestKey;
    const best = key ? loadBest(key) : 0;
    totalBest += best;
    const bestValEl = tile.querySelector('[data-best-value]');
    if (bestValEl) {
      bestValEl.textContent = best.toLocaleString();
    }
  });

  if (totalScoreEl) {
    totalScoreEl.textContent = totalBest.toLocaleString();
  }

  // Keyboard + Gamepad navigation across tiles
  let selectedIdx = -1;
  let lastNavAt = 0;

  function selectTile(idx) {
    if (!tiles.length) return;
    selectedIdx = ((idx % tiles.length) + tiles.length) % tiles.length;
    tiles.forEach((t, i) => t.classList.toggle('is-selected', i === selectedIdx));
    tiles[selectedIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  tiles.forEach((tile, i) => {
    tile.addEventListener('pointerenter', () => {
      selectedIdx = i;
      tiles.forEach((t, idx) => t.classList.toggle('is-selected', idx === i));
    });
    tile.addEventListener('click', () => {
      if (window.soundFX) {
        window.soundFX.unlock();
        window.soundFX.start();
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(e.code)) {
      e.preventDefault();
      selectTile(selectedIdx < 0 ? 0 : selectedIdx + 1);
      window.soundFX.move();
    } else if (['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(e.code)) {
      e.preventDefault();
      selectTile(selectedIdx < 0 ? 0 : selectedIdx - 1);
      window.soundFX.move();
    } else if ((e.code === 'Enter' || e.code === 'Space') && selectedIdx >= 0) {
      e.preventDefault();
      tiles[selectedIdx].click();
    }
  });

  const gpTracker = createGamepadTracker();
  function pollHubGamepad() {
    gpTracker.poll(({ gp, isPressed, justPressed }) => {
      const now = performance.now();
      const axX = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
      const axY = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;

      const next = justPressed(15) || justPressed(13) || ((axX > 0.55 || axY > 0.55) && now - lastNavAt > 200);
      const prev = justPressed(14) || justPressed(12) || ((axX < -0.55 || axY < -0.55) && now - lastNavAt > 200);

      if (next) {
        lastNavAt = now;
        selectTile(selectedIdx < 0 ? 0 : selectedIdx + 1);
        window.soundFX.move();
      } else if (prev) {
        lastNavAt = now;
        selectTile(selectedIdx < 0 ? 0 : selectedIdx - 1);
        window.soundFX.move();
      }

      if (justPressed(0) || justPressed(9)) {
        const target = selectedIdx >= 0 ? tiles[selectedIdx] : tiles[0];
        if (target) target.click();
      }
    });
    requestAnimationFrame(pollHubGamepad);
  }
  requestAnimationFrame(pollHubGamepad);
})();
