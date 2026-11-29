(() => {
  'use strict';

  const { loadBest, initSoundControls, createGamepadTracker } = window.ArcadeShell;
  const cloud = window.ArcadeCloud;

  initSoundControls(() => window.soundFX.rotate());

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }

  const tiles = Array.from(document.querySelectorAll('.game-tile'));
  const totalScoreEl = document.getElementById('hub-total-score');

  function refreshScores() {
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
  }

  refreshScores();
  window.addEventListener('brick-arcade:scores-synced', refreshScores);

  // Cloud Account & Leaderboard Modals
  const btnAccount = document.getElementById('btn-account');
  const btnAccountAvatarSlot = document.getElementById('btn-account-avatar-slot');
  const btnAccountLabel = document.getElementById('btn-account-label');
  const btnLeaderboard = document.getElementById('btn-leaderboard');

  const cloudModal = document.getElementById('cloud-modal');
  const btnCloseCloud = document.getElementById('btn-close-cloud');
  const cloudNotConfigured = document.getElementById('cloud-not-configured');
  const cloudAuthView = document.getElementById('cloud-auth-view');
  const cloudProfileView = document.getElementById('cloud-profile-view');
  const authForm = document.getElementById('cloud-auth-form');
  const fieldPlayerName = document.getElementById('field-player-name');
  const authNameInput = document.getElementById('auth-name');
  const authEmailInput = document.getElementById('auth-email');
  const authPassInput = document.getElementById('auth-password');
  const authFeedback = document.getElementById('auth-feedback');
  const btnAuthSubmit = document.getElementById('btn-auth-submit');
  const btnGoogleAuth = document.getElementById('btn-google-auth');
  const profileAvatarSlot = document.getElementById('profile-avatar-slot');
  const profileNameEl = document.getElementById('profile-name');
  const profileEmailEl = document.getElementById('profile-email');
  const profileFeedback = document.getElementById('profile-feedback');
  const btnSyncNow = document.getElementById('btn-sync-now');
  const btnSignOut = document.getElementById('btn-sign-out');

  const lbModal = document.getElementById('leaderboard-modal');
  const btnCloseLb = document.getElementById('btn-close-lb');
  const lbStatus = document.getElementById('lb-status');
  const lbList = document.getElementById('lb-list');

  let authMode = 'signin';
  let activeLbScope = 'total';

  function anyModalOpen() {
    return (cloudModal && !cloudModal.classList.contains('hidden')) ||
      (lbModal && !lbModal.classList.contains('hidden'));
  }

  function showAuthMsg(el, text, kind = '') {
    if (!el) return;
    el.textContent = text;
    el.className = 'auth-msg' + (kind ? ` ${kind}` : '');
    el.classList.remove('hidden');
  }

  function createAvatarEl(name, avatarUrl, sizeClass = '') {
    const cls = sizeClass ? ` ${sizeClass}` : '';
    const makeFallback = () => {
      const span = document.createElement('span');
      span.className = `avatar-fallback${cls}`;
      span.textContent = (String(name || 'P').trim()[0] || 'P').toUpperCase();
      return span;
    };

    if (!avatarUrl) return makeFallback();

    const img = document.createElement('img');
    img.className = `avatar-circle${cls}`;
    img.src = avatarUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      if (img.parentNode) img.replaceWith(makeFallback());
    }, { once: true });
    return img;
  }

  function updateCloudUI() {
    const configured = cloud && cloud.isConfigured();
    const user = cloud ? cloud.getUser() : null;

    if (btnAccount && btnAccountLabel) {
      btnAccount.classList.toggle('is-signed-in', Boolean(user));
      const pName = user ? cloud.getPlayerName(user) : '';
      const pAvatar = user ? cloud.getPlayerAvatar(user) : null;
      btnAccountLabel.textContent = user ? pName.toUpperCase() : 'SIGN IN';

      if (btnAccountAvatarSlot) {
        btnAccountAvatarSlot.innerHTML = '';
        if (user) {
          btnAccountAvatarSlot.appendChild(createAvatarEl(pName, pAvatar, 'sm'));
        } else {
          btnAccountAvatarSlot.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path></svg>';
        }
      }
    }

    if (!cloudModal || cloudModal.classList.contains('hidden')) return;

    cloudNotConfigured.classList.toggle('hidden', configured);
    cloudAuthView.classList.toggle('hidden', !configured || Boolean(user));
    cloudProfileView.classList.toggle('hidden', !configured || !user);

    if (user) {
      const pName = cloud.getPlayerName(user);
      const pAvatar = cloud.getPlayerAvatar(user);
      profileNameEl.textContent = pName;
      profileEmailEl.textContent = user.email || '';
      if (profileAvatarSlot) {
        profileAvatarSlot.innerHTML = '';
        profileAvatarSlot.appendChild(createAvatarEl(pName, pAvatar, 'lg'));
      }
    }
  }

  function openCloudModal() {
    if (!cloudModal) return;
    if (authFeedback) authFeedback.classList.add('hidden');
    if (profileFeedback) profileFeedback.classList.add('hidden');
    cloudModal.classList.remove('hidden');
    updateCloudUI();
  }

  function closeModals() {
    if (cloudModal) cloudModal.classList.add('hidden');
    if (lbModal) lbModal.classList.add('hidden');
  }

  document.querySelectorAll('[data-auth-mode]').forEach((tab) => {
    tab.addEventListener('click', () => {
      authMode = tab.dataset.authMode === 'signup' ? 'signup' : 'signin';
      document.querySelectorAll('[data-auth-mode]').forEach((t) => {
        t.classList.toggle('active', t.dataset.authMode === authMode);
      });
      fieldPlayerName.classList.toggle('hidden', authMode !== 'signup');
      authPassInput.setAttribute('autocomplete', authMode === 'signup' ? 'new-password' : 'current-password');
      btnAuthSubmit.textContent = authMode === 'signup' ? 'CREATE ACCOUNT' : 'SIGN IN & SYNC';
      if (authFeedback) authFeedback.classList.add('hidden');
    });
  });

  if (btnAccount) btnAccount.addEventListener('click', openCloudModal);
  if (btnCloseCloud) btnCloseCloud.addEventListener('click', closeModals);
  if (cloudModal) {
    cloudModal.addEventListener('click', (e) => {
      if (e.target === cloudModal) closeModals();
    });
  }

  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!cloud) return;
      const email = authEmailInput.value.trim();
      const password = authPassInput.value;
      const playerName = authNameInput.value.trim();

      btnAuthSubmit.disabled = true;
      showAuthMsg(authFeedback, authMode === 'signup' ? 'Creating account...' : 'Signing in...');
      try {
        if (authMode === 'signup') {
          const res = await cloud.signUpWithPassword(email, password, playerName);
          if (res && res.user && !res.session) {
            showAuthMsg(authFeedback, 'Check your email to confirm your account, then sign in!', 'success');
          } else {
            showAuthMsg(authFeedback, 'Account created and scores synced!', 'success');
            updateCloudUI();
          }
        } else {
          await cloud.signInWithPassword(email, password);
          showAuthMsg(authFeedback, 'Signed in and scores synced!', 'success');
          updateCloudUI();
        }
      } catch (err) {
        showAuthMsg(authFeedback, err && err.message ? err.message : 'Authentication failed.', 'error');
      } finally {
        btnAuthSubmit.disabled = false;
      }
    });
  }

  if (btnGoogleAuth) {
    btnGoogleAuth.addEventListener('click', async () => {
      if (!cloud) return;
      try {
        await cloud.signInWithGoogle();
      } catch (err) {
        showAuthMsg(authFeedback, err && err.message ? err.message : 'Google sign-in failed.', 'error');
      }
    });
  }

  if (btnSyncNow) {
    btnSyncNow.addEventListener('click', async () => {
      if (!cloud) return;
      btnSyncNow.disabled = true;
      const ok = await cloud.syncAllScores();
      btnSyncNow.disabled = false;
      showAuthMsg(
        profileFeedback,
        ok ? 'All 6 game scores synced across devices!' : 'Sync failed. Please try again.',
        ok ? 'success' : 'error'
      );
    });
  }

  if (btnSignOut) {
    btnSignOut.addEventListener('click', async () => {
      if (!cloud) return;
      await cloud.signOut();
      updateCloudUI();
    });
  }

  async function loadLeaderboard(scope) {
    activeLbScope = scope;
    document.querySelectorAll('[data-lb-scope]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lbScope === scope);
    });

    if (!cloud || !cloud.isConfigured()) {
      lbList.innerHTML = '';
      showAuthMsg(lbStatus, 'Configure Supabase in shared/cloud-config.js to enable global leaderboards.');
      return;
    }

    lbList.innerHTML = '';
    showAuthMsg(lbStatus, 'Loading top scores...');
    try {
      const { rows } = await cloud.fetchLeaderboard(scope);
      if (!rows.length) {
        showAuthMsg(lbStatus, 'No scores recorded yet. Sign in and set the first record!');
        return;
      }
      lbStatus.classList.add('hidden');
      const me = cloud.getUser();
      rows.forEach((row, i) => {
        const li = document.createElement('li');
        li.className = 'lb-row' + (me && row.userId === me.id ? ' is-me' : '');

        const left = document.createElement('div');
        left.className = 'lb-left';
        const rank = document.createElement('span');
        rank.className = 'lb-rank' + (i < 3 ? ` top-${i + 1}` : '');
        rank.textContent = `#${i + 1}`;
        const avatar = createAvatarEl(row.name, row.avatarUrl);
        const name = document.createElement('span');
        name.className = 'lb-name';
        name.textContent = row.name;
        left.append(rank, avatar, name);

        const sc = document.createElement('span');
        sc.className = 'lb-score';
        sc.textContent = row.score.toLocaleString();

        li.append(left, sc);
        lbList.appendChild(li);
      });
    } catch (err) {
      showAuthMsg(lbStatus, err && err.message ? err.message : 'Failed to load leaderboard.', 'error');
    }
  }

  if (btnLeaderboard) {
    btnLeaderboard.addEventListener('click', () => {
      if (!lbModal) return;
      lbModal.classList.remove('hidden');
      loadLeaderboard(activeLbScope);
    });
  }
  if (btnCloseLb) btnCloseLb.addEventListener('click', closeModals);
  if (lbModal) {
    lbModal.addEventListener('click', (e) => {
      if (e.target === lbModal) closeModals();
    });
  }
  document.querySelectorAll('[data-lb-scope]').forEach((btn) => {
    btn.addEventListener('click', () => loadLeaderboard(btn.dataset.lbScope));
  });

  window.addEventListener('brick-arcade:cloud-change', updateCloudUI);
  updateCloudUI();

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
    if (e.code === 'Escape' && anyModalOpen()) {
      e.preventDefault();
      closeModals();
      return;
    }
    if (anyModalOpen()) return;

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
    gpTracker.poll(({ gp, justPressed }) => {
      if (anyModalOpen()) return;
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
