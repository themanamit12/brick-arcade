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

  function loadBest(key) {
    try {
      return parseInt(localStorage.getItem(key) || '0', 10) || 0;
    } catch (_) {
      return 0;
    }
  }

  function saveBest(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch (_) {
      // Ignore storage errors
    }
    if (window.ArcadeCloud && typeof window.ArcadeCloud.pushBest === 'function') {
      window.ArcadeCloud.pushBest(key, val);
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

  function bumpStat(el) {
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 200);
  }

  function spawnCallout(layerEl, text, color = '#38bdf8', isSub = false, topPct = 38) {
    if (!layerEl) return;
    const el = document.createElement('div');
    el.className = 'callout-msg' + (isSub ? ' sub' : '');
    el.textContent = text;
    el.style.color = color;
    el.style.top = `${topPct}%`;
    layerEl.appendChild(el);
    setTimeout(() => el.remove(), 980);
  }

  function initSoundControls(previewFn) {
    const btnSound = document.getElementById('btn-sound');
    const soundSlider = document.getElementById('sound-slider');

    function updateSoundIcon() {
      if (!btnSound || !window.soundFX) return;
      const active = window.soundFX.enabled && window.soundFX.volume > 0;
      const onIcon = btnSound.querySelector('.icon-sound-on');
      const offIcon = btnSound.querySelector('.icon-sound-off');
      if (onIcon) onIcon.classList.toggle('hidden', !active);
      if (offIcon) offIcon.classList.toggle('hidden', active);

      if (soundSlider) {
        const pct = window.soundFX.enabled ? Math.round(window.soundFX.volume * 100) : 0;
        soundSlider.value = String(pct);
        soundSlider.style.setProperty('--vol', `${pct}%`);
      }
    }

    if (btnSound) {
      btnSound.addEventListener('click', () => {
        window.soundFX.setEnabled(!window.soundFX.enabled);
        updateSoundIcon();
        if (window.soundFX.enabled && typeof previewFn === 'function') previewFn();
      });
    }

    if (soundSlider) {
      let lastPreviewTime = 0;
      soundSlider.addEventListener('input', () => {
        const pct = Math.max(0, Math.min(100, Number(soundSlider.value) || 0));
        window.soundFX.setVolume(pct / 100);
        updateSoundIcon();
        const now = performance.now();
        if (pct > 0 && now - lastPreviewTime > 120) {
          lastPreviewTime = now;
          if (typeof previewFn === 'function') previewFn();
        }
      });
    }

    updateSoundIcon();
    return { updateSoundIcon };
  }

  function initDprCanvas(canvas, cssW, cssH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function drawBrickCell(ctx, px, py, size, style, alpha = 1) {
    const pad = Math.max(1, Math.round(size * 0.06));
    const inner = size - pad * 2;
    const x = px + pad;
    const y = py + pad;
    const r = Math.max(2, Math.round(size * 0.16));

    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = style.fill;
    ctx.beginPath();
    ctx.roundRect(x, y, inner, inner, r);
    ctx.fill();

    // Top-left bevel highlight
    ctx.fillStyle = style.light;
    ctx.globalAlpha = alpha * 0.45;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, inner - 2, Math.max(2, inner * 0.24), Math.max(1, r - 1));
    ctx.fill();

    // Inner glossy core
    ctx.globalAlpha = alpha * 0.28;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + inner * 0.22, y + inner * 0.24, inner * 0.56, inner * 0.18);

    // Bottom-right shadow
    ctx.globalAlpha = alpha * 0.52;
    ctx.fillStyle = style.dark;
    ctx.fillRect(x + 2, y + inner - Math.max(2, inner * 0.18), inner - 4, Math.max(2, inner * 0.16));

    ctx.restore();
  }

  function createGamepadTracker() {
    const prevButtons = new Map();
    const gamepadPill = document.getElementById('gamepad-pill');
    const controlsGamepadIcon = document.getElementById('controls-gamepad-icon');
    const gamepadShortcutsEl = document.getElementById('gamepad-shortcuts');

    function setConnectedUI(connected) {
      if (gamepadPill) gamepadPill.classList.toggle('hidden', !connected);
      if (controlsGamepadIcon) controlsGamepadIcon.classList.toggle('hidden', !connected);
      if (gamepadShortcutsEl) gamepadShortcutsEl.classList.toggle('hidden', !connected);
    }

    function updateIndicator() {
      if (!navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      let anyConnected = false;
      for (const gp of pads) {
        if (gp && gp.connected) {
          anyConnected = true;
          break;
        }
      }
      setConnectedUI(anyConnected);
    }

    window.addEventListener('gamepadconnected', (e) => {
      updateIndicator();
      if (e.gamepad) {
        prevButtons.set(e.gamepad.index, e.gamepad.buttons.map((b) => Boolean(b && b.pressed)));
      }
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad) prevButtons.delete(e.gamepad.index);
      updateIndicator();
    });

    updateIndicator();

    return {
      poll(onPad) {
        if (!navigator.getGamepads) return;
        const pads = navigator.getGamepads();
        let anyConnected = false;

        for (const gp of pads) {
          if (!gp || !gp.connected) continue;
          anyConnected = true;
          const btns = gp.buttons || [];
          const prev = prevButtons.get(gp.index) || [];
          const isPressed = (idx) => Boolean(btns[idx] && (btns[idx].pressed || btns[idx].value > 0.5));
          const justPressed = (idx) => isPressed(idx) && !prev[idx];

          for (let i = 0; i < btns.length; i++) {
            if (isPressed(i) && !prev[i]) {
              if (window.soundFX) window.soundFX.unlock();
              break;
            }
          }

          onPad({ gp, isPressed, justPressed });
          prevButtons.set(gp.index, btns.map((b) => Boolean(b && (b.pressed || b.value > 0.5))));
        }

        if (gamepadPill && gamepadPill.classList.contains('hidden') === anyConnected) {
          setConnectedUI(anyConnected);
        }
      }
    };
  }

  window.ArcadeShell = {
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
  };
})();
