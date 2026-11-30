(() => {
  'use strict';

  const { loadBest, initSoundControls, createGamepadTracker } = window.ArcadeShell;
  const cloud = window.ArcadeCloud;
  const hubMusic = window.HubMusic;
  let userPickedTrack = false;

  const BEST_KEY_TO_TRACK = [
    { key: 'tetrix_best', id: 'tetrix' },
    { key: 'snake_best', id: 'snake' },
    { key: 'breaker_best', id: 'breaker' },
    { key: 'racing_best', id: 'racing' },
    { key: 'shooter_best', id: 'shooter' },
    { key: 'tank_best', id: 'tank' }
  ];

  function getTopScoreTrackId() {
    let bestId = 'tetrix';
    let bestVal = 0;
    BEST_KEY_TO_TRACK.forEach(({ key, id }) => {
      const val = loadBest(key);
      if (val > bestVal) {
        bestVal = val;
        bestId = id;
      }
    });
    return bestId;
  }

  const soundControls = initSoundControls(() => window.soundFX.rotate());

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
  const lbTop3Stage = document.getElementById('lb-top3-stage');
  const lbTop3 = document.getElementById('lb-top3');
  const lbList = document.getElementById('lb-list');
  const lbSearchInput = document.getElementById('lb-search-input');
  const lbSearchClear = document.getElementById('lb-search-clear');
  let cachedLbRows = [];

  const top3Strip = document.getElementById('top3-strip');
  const top3Cards = document.getElementById('top3-cards');
  const hofSection = document.getElementById('hall-of-fame');
  const hofSubtitle = document.getElementById('hof-subtitle');
  const hofCtaBtn = document.getElementById('hof-cta-btn');
  const hofStatus = document.getElementById('hof-status');
  const hofTop3 = document.getElementById('hof-top3');
  const hofList = document.getElementById('hof-list');

  let authMode = 'signin';
  let activeLbScope = 'total';
  let activeHofScope = 'total';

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

  function buildLeaderboardRow(row, i, me) {
    const isMe = Boolean(me && row.userId === me.id);
    const li = document.createElement('li');
    li.className = 'lb-row' + (isMe ? ' is-me' : '');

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

    if (isMe) {
      const you = document.createElement('span');
      you.className = 'lb-you-pill';
      you.textContent = 'YOU';
      left.appendChild(you);
    }

    const sc = document.createElement('span');
    sc.className = 'lb-score';
    sc.textContent = row.score.toLocaleString();

    li.append(left, sc);
    return li;
  }

  const TROPHY_THEMES = {
    1: {
      cupTop: '#fff7cc',
      cupMid: '#fbbf24',
      cupDark: '#b45309',
      rim: '#fde68a',
      handle: '#f59e0b',
      baseTop: '#f59e0b',
      baseDark: '#78350f',
      plaque: '#181003',
      stroke: '#fef08a'
    },
    2: {
      cupTop: '#ffffff',
      cupMid: '#cbd5e1',
      cupDark: '#475569',
      rim: '#f1f5f9',
      handle: '#94a3b8',
      baseTop: '#94a3b8',
      baseDark: '#1e293b',
      plaque: '#0b1220',
      stroke: '#e2e8f0'
    },
    3: {
      cupTop: '#ffedd5',
      cupMid: '#ea8c47',
      cupDark: '#7c2d12',
      rim: '#fdba74',
      handle: '#d97706',
      baseTop: '#c26528',
      baseDark: '#431407',
      plaque: '#180904',
      stroke: '#fdba74'
    }
  };

  function buildTrophySvg(rankNum, idPrefix = 'tr') {
    const t = TROPHY_THEMES[rankNum] || TROPHY_THEMES[3];
    const p = `${idPrefix}-${rankNum}`;
    const crown = rankNum === 1
      ? `<path d="M74 17 L78 8 L85 13 L90 5 L95 13 L102 8 L106 17 Z" fill="url(#${p}-cup)" stroke="${t.stroke}" stroke-width="1.2" stroke-linejoin="round" />`
      : '';
    return `
      <svg class="trophy-svg" viewBox="0 0 180 198" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-cup" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${t.cupTop}" />
            <stop offset="48%" stop-color="${t.cupMid}" />
            <stop offset="100%" stop-color="${t.cupDark}" />
          </linearGradient>
          <linearGradient id="${p}-base" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="${t.baseTop}" />
            <stop offset="100%" stop-color="${t.baseDark}" />
          </linearGradient>
        </defs>
        ${crown}
        <!-- Handles -->
        <path d="M44 34 C13 34, 13 84, 49 93" fill="none" stroke="${t.handle}" stroke-width="8.5" stroke-linecap="round" />
        <path d="M44 34 C16 34, 16 82, 48 91" fill="none" stroke="${t.cupTop}" stroke-width="2.4" stroke-linecap="round" opacity="0.7" />
        <path d="M136 34 C167 34, 167 84, 131 93" fill="none" stroke="${t.handle}" stroke-width="8.5" stroke-linecap="round" />
        <path d="M136 34 C164 34, 164 82, 132 91" fill="none" stroke="${t.cupTop}" stroke-width="2.4" stroke-linecap="round" opacity="0.7" />

        <!-- Chalice Body & Stem -->
        <path d="M38 24 L142 24 C142 84, 114 110, 102 120 L107 144 L73 144 L78 120 C66 110, 38 84, 38 24 Z"
          fill="url(#${p}-cup)" stroke="${t.stroke}" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M47 31 C47 68, 60 95, 76 112" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" opacity="0.32" />

        <!-- Cup Rim -->
        <rect x="33" y="19" width="114" height="9" rx="4.5" fill="${t.rim}" stroke="${t.stroke}" stroke-width="1.2" />

        <!-- Ornate Avatar Frame -->
        <circle cx="90" cy="62" r="28" fill="url(#${p}-base)" stroke="${t.stroke}" stroke-width="2" />
        <circle cx="90" cy="62" r="24" fill="${t.plaque}" />

        <!-- Laurel Accent behind Rank Badge -->
        <path d="M67 98 C68 107, 76 111, 84 111" fill="none" stroke="${t.stroke}" stroke-width="2.4" stroke-linecap="round" opacity="0.85" />
        <path d="M113 98 C112 107, 104 111, 96 111" fill="none" stroke="${t.stroke}" stroke-width="2.4" stroke-linecap="round" opacity="0.85" />

        <!-- Pedestal Base & Score Plaque -->
        <path d="M46 144 L134 144 L141 154 L39 154 Z" fill="${t.rim}" stroke="${t.stroke}" stroke-width="1.2" />
        <path d="M32 154 L148 154 L160 194 L20 194 Z" fill="url(#${p}-base)" stroke="${t.stroke}" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M38 162 L142 162 L150 187 L30 187 Z" fill="${t.plaque}" stroke="${t.stroke}" stroke-width="1" opacity="0.94" />
      </svg>
    `;
  }

  function renderTrophyShelf(containerEl, rows, me, idPrefix = 'tr') {
    if (!containerEl || !rows || !rows.length) return;
    const topRows = rows.slice(0, 3);
    // Podium order: #2 left, #1 center, #3 right (when 3 players)
    const podiumOrder = topRows.length >= 3 ? [1, 0, 2] : (topRows.length === 2 ? [1, 0] : [0]);

    containerEl.innerHTML = '';
    podiumOrder.forEach((idx) => {
      const row = topRows[idx];
      if (!row) return;
      const rankNum = idx + 1;
      const isMe = Boolean(me && row.userId === me.id);

      const slot = document.createElement('div');
      slot.className = `trophy-slot rank-${rankNum}` + (isMe ? ' is-me' : '');
      slot.setAttribute('aria-label', `Rank ${rankNum}: ${row.name}, ${row.score.toLocaleString()} points`);

      const cupWrap = document.createElement('div');
      cupWrap.className = 'trophy-cup-wrap';
      cupWrap.innerHTML = buildTrophySvg(rankNum, idPrefix);

      const avatarRing = document.createElement('div');
      avatarRing.className = 'trophy-avatar-ring';
      avatarRing.appendChild(createAvatarEl(row.name, row.avatarUrl, 'trophy-avatar'));

      const rankBadge = document.createElement('span');
      rankBadge.className = 'trophy-rank-badge';
      rankBadge.textContent = String(rankNum);

      const nameplate = document.createElement('div');
      nameplate.className = 'trophy-nameplate';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'trophy-name';
      nameSpan.textContent = row.name;
      nameplate.appendChild(nameSpan);
      if (isMe) {
        const youTag = document.createElement('span');
        youTag.className = 'trophy-you';
        youTag.textContent = 'YOU';
        nameplate.appendChild(youTag);
      }

      const scorePlaque = document.createElement('div');
      scorePlaque.className = 'trophy-base-score';
      const coin = document.createElement('span');
      coin.className = 'trophy-coin';
      coin.setAttribute('aria-hidden', 'true');
      const scoreVal = document.createElement('span');
      scoreVal.className = 'trophy-score-val';
      scoreVal.textContent = row.score.toLocaleString();
      scorePlaque.append(coin, scoreVal);

      cupWrap.append(avatarRing, rankBadge, nameplate, scorePlaque);
      slot.appendChild(cupWrap);
      containerEl.appendChild(slot);
    });
  }

  function renderTop3Strip(rows, me) {
    if (!top3Strip || !top3Cards) return;
    if (!rows || !rows.length) {
      top3Strip.classList.add('hidden');
      return;
    }
    renderTrophyShelf(top3Cards, rows, me, 'tr');
    top3Strip.classList.remove('hidden');
  }

  const HOF_TIERS = [
    { label: 'GRAND CHAMPION', medal: '1ST' },
    { label: 'SILVER RIVAL', medal: '2ND' },
    { label: 'BRONZE CONTENDER', medal: '3RD' }
  ];

  function buildHofSpotlightCard(row, idx, topScore, me) {
    const rankNum = idx + 1;
    const isMe = Boolean(me && row.userId === me.id);
    const tier = HOF_TIERS[idx] || HOF_TIERS[2];
    const pct = topScore > 0 ? Math.max(8, Math.min(100, Math.round((row.score / topScore) * 100))) : 100;

    const card = document.createElement('div');
    card.className = `hof-top-card rank-${rankNum}` + (isMe ? ' is-me' : '');

    const mainRow = document.createElement('div');
    mainRow.className = 'hof-card-main';

    const left = document.createElement('div');
    left.className = 'hof-card-left';

    const medal = document.createElement('span');
    medal.className = 'hof-card-medal';
    if (rankNum === 1) {
      const crown = document.createElement('span');
      crown.className = 'hof-card-crown';
      crown.setAttribute('aria-hidden', 'true');
      crown.innerHTML = '<svg viewBox="0 0 24 18" fill="currentColor"><path d="M2 15L4 4l5 5 3-7 3 7 5-5 2 11H2z"/></svg>';
      medal.appendChild(crown);
    }
    const medalText = document.createElement('span');
    medalText.textContent = `#${rankNum}`;
    medal.appendChild(medalText);

    const avatar = createAvatarEl(row.name, row.avatarUrl);
    const meta = document.createElement('div');
    meta.className = 'hof-card-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'hof-card-name-row';
    const nameEl = document.createElement('span');
    nameEl.className = 'hof-card-name';
    nameEl.textContent = row.name;
    nameRow.appendChild(nameEl);
    if (isMe) {
      const you = document.createElement('span');
      you.className = 'lb-you-pill';
      you.textContent = 'YOU';
      nameRow.appendChild(you);
    }

    const tierEl = document.createElement('span');
    tierEl.className = 'hof-card-tier';
    tierEl.textContent = tier.label;
    meta.append(nameRow, tierEl);
    left.append(medal, avatar, meta);

    const scoreRow = document.createElement('div');
    scoreRow.className = 'hof-card-score-row';
    const scoreVal = document.createElement('strong');
    scoreVal.className = 'hof-card-score';
    scoreVal.textContent = row.score.toLocaleString();
    const ptsLabel = document.createElement('span');
    ptsLabel.className = 'hof-card-pts';
    ptsLabel.textContent = 'PTS';
    scoreRow.append(scoreVal, ptsLabel);

    mainRow.append(left, scoreRow);

    const barTrack = document.createElement('div');
    barTrack.className = 'hof-card-bar-track';
    const barFill = document.createElement('div');
    barFill.className = 'hof-card-bar-fill';
    barFill.style.width = `${pct}%`;
    barTrack.appendChild(barFill);

    card.append(mainRow, barTrack);
    return card;
  }

  async function loadHallOfFame(scope = activeHofScope) {
    activeHofScope = scope;
    document.querySelectorAll('[data-hof-scope]').forEach((b) => {
      b.classList.toggle('active', b.dataset.hofScope === scope);
    });

    const user = cloud ? cloud.getUser() : null;
    if (hofCtaBtn) {
      hofCtaBtn.textContent = user ? 'SYNC MY SCORES' : 'SIGN IN TO COMPETE';
    }

    if (!hofList || !hofStatus) return;
    if (!cloud || !cloud.isConfigured()) {
      if (hofSection) hofSection.classList.add('hidden');
      return;
    }

    try {
      const { rows } = await cloud.fetchLeaderboard(scope);
      if (scope === 'total') {
        renderTop3Strip(rows, user);
      }

      if (hofTop3) hofTop3.innerHTML = '';
      hofList.innerHTML = '';
      if (!rows.length) {
        if (hofTop3) hofTop3.classList.add('hidden');
        hofList.classList.add('hidden');
        showAuthMsg(hofStatus, 'No scores yet for this cartridge. Be the first to claim #1!');
        if (hofSubtitle) {
          hofSubtitle.textContent = 'Set a new high score and claim the #1 crown.';
        }
        return;
      }

      hofStatus.classList.add('hidden');
      const topScore = rows[0].score;
      if (hofTop3) {
        rows.slice(0, 3).forEach((row, i) => {
          hofTop3.appendChild(buildHofSpotlightCard(row, i, topScore, user));
        });
        hofTop3.classList.remove('hidden');
      }

      const restRows = rows.slice(3, 10);
      if (restRows.length) {
        restRows.forEach((row, i) => {
          hofList.appendChild(buildLeaderboardRow(row, i + 3, user));
        });
        hofList.classList.remove('hidden');
      } else {
        hofList.classList.add('hidden');
      }

      if (hofSubtitle) {
        if (!user) {
          hofSubtitle.textContent = `Beat ${rows[0].name}'s ${rows[0].score.toLocaleString()} to claim #1!`;
        } else {
          const myIdx = rows.findIndex((r) => r.userId === user.id);
          if (myIdx === 0) {
            hofSubtitle.textContent = 'You hold #1! Keep pushing your record higher.';
          } else if (myIdx > 0) {
            const gap = Math.max(1, rows[0].score - rows[myIdx].score);
            hofSubtitle.textContent = `You're ranked #${myIdx + 1} — ${gap.toLocaleString()} pts behind #1!`;
          } else {
            hofSubtitle.textContent = 'Play any cartridge while signed in to enter the rankings!';
          }
        }
      }
    } catch (err) {
      showAuthMsg(hofStatus, err && err.message ? err.message : 'Could not load rankings.', 'error');
    }
  }

  function renderLeaderboardModalRows() {
    if (!lbList || !lbStatus) return;
    const rawQuery = lbSearchInput ? lbSearchInput.value.trim() : '';
    const query = rawQuery.toLowerCase();
    if (lbSearchClear) {
      lbSearchClear.classList.toggle('hidden', rawQuery.length === 0);
    }

    lbList.innerHTML = '';

    if (!cachedLbRows.length) {
      if (lbTop3) lbTop3.innerHTML = '';
      if (lbTop3Stage) lbTop3Stage.classList.add('hidden');
      lbList.classList.add('hidden');
      showAuthMsg(lbStatus, 'No scores recorded yet. Sign in and set the first record!');
      return;
    }

    const me = cloud ? cloud.getUser() : null;
    if (lbTop3 && lbTop3Stage) {
      renderTrophyShelf(lbTop3, cachedLbRows, me, 'lb');
      lbTop3Stage.classList.remove('hidden');
    }

    if (query) {
      const matches = [];
      cachedLbRows.forEach((row, idx) => {
        if (String(row.name || '').toLowerCase().includes(query)) {
          matches.push({ row, idx });
        }
      });

      if (!matches.length) {
        lbList.classList.add('hidden');
        showAuthMsg(lbStatus, `No players found matching "${rawQuery}".`);
        return;
      }

      lbStatus.classList.add('hidden');
      matches.forEach(({ row, idx }) => {
        lbList.appendChild(buildLeaderboardRow(row, idx, me));
      });
      lbList.classList.remove('hidden');
      return;
    }

    lbStatus.classList.add('hidden');
    const restRows = cachedLbRows.slice(3);
    if (restRows.length) {
      restRows.forEach((row, i) => {
        lbList.appendChild(buildLeaderboardRow(row, i + 3, me));
      });
      lbList.classList.remove('hidden');
    } else {
      lbList.classList.add('hidden');
    }
  }

  async function loadLeaderboard(scope) {
    activeLbScope = scope;
    document.querySelectorAll('[data-lb-scope]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lbScope === scope);
    });

    if (!cloud || !cloud.isConfigured()) {
      cachedLbRows = [];
      if (lbTop3) lbTop3.innerHTML = '';
      if (lbTop3Stage) lbTop3Stage.classList.add('hidden');
      lbList.innerHTML = '';
      showAuthMsg(lbStatus, 'Configure Supabase in shared/cloud-config.js to enable global leaderboards.');
      return;
    }

    if (lbTop3) lbTop3.innerHTML = '';
    if (lbTop3Stage) lbTop3Stage.classList.add('hidden');
    lbList.innerHTML = '';
    showAuthMsg(lbStatus, 'Loading top scores...');
    try {
      const { rows } = await cloud.fetchLeaderboard(scope, 100);
      cachedLbRows = rows || [];
      renderLeaderboardModalRows();
    } catch (err) {
      cachedLbRows = [];
      showAuthMsg(lbStatus, err && err.message ? err.message : 'Failed to load leaderboard.', 'error');
    }
  }

  if (hofCtaBtn) {
    hofCtaBtn.addEventListener('click', async () => {
      const user = cloud ? cloud.getUser() : null;
      if (!user) {
        openCloudModal();
        return;
      }
      hofCtaBtn.disabled = true;
      await cloud.syncAllScores();
      await loadHallOfFame(activeHofScope);
      hofCtaBtn.disabled = false;
    });
  }

  document.querySelectorAll('[data-hof-scope]').forEach((btn) => {
    btn.addEventListener('click', () => loadHallOfFame(btn.dataset.hofScope));
  });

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
  if (lbSearchInput) {
    lbSearchInput.addEventListener('input', renderLeaderboardModalRows);
  }
  if (lbSearchClear) {
    lbSearchClear.addEventListener('click', () => {
      if (lbSearchInput) {
        lbSearchInput.value = '';
        lbSearchInput.focus();
      }
      renderLeaderboardModalRows();
    });
  }

  window.addEventListener('brick-arcade:cloud-change', () => {
    updateCloudUI();
    if (hofCtaBtn && cloud) {
      hofCtaBtn.textContent = cloud.getUser() ? 'SYNC MY SCORES' : 'SIGN IN TO COMPETE';
    }
  });
  window.addEventListener('brick-arcade:scores-synced', () => {
    refreshScores();
    if (hubMusic && !userPickedTrack) {
      hubMusic.setTrackById(getTopScoreTrackId());
    }
    loadHallOfFame(activeHofScope);
    if (activeHofScope !== 'total' && cloud && cloud.isConfigured()) {
      cloud.fetchLeaderboard('total').then(({ rows }) => renderTop3Strip(rows, cloud.getUser())).catch(() => {});
    }
  });
  updateCloudUI();
  loadHallOfFame('total');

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

  // Retro Cartridge Music Player
  const cartPlayer = document.getElementById('cart-player');
  const btnBgmToggle = document.getElementById('btn-bgm-toggle');
  const btnBgmNext = document.getElementById('btn-bgm-next');
  const cartTrackNum = document.getElementById('cart-track-num');
  const cartTrackTitle = document.getElementById('cart-track-title');
  const cartTrackSub = document.getElementById('cart-track-sub');

  function renderCartPlayer(state) {
    if (!cartPlayer || !state) return;
    cartPlayer.classList.toggle('is-playing', state.isPlaying);
    cartPlayer.style.setProperty('--cart-accent', state.track.accent);

    if (cartTrackNum) {
      cartTrackNum.textContent = `${String(state.trackIndex + 1).padStart(2, '0')}/${String(state.totalTracks).padStart(2, '0')}`;
    }
    if (cartTrackTitle) cartTrackTitle.textContent = state.track.title;
    if (cartTrackSub) {
      cartTrackSub.textContent = state.isPlaying
        ? state.track.subtitle
        : (state.waitingAutoPlay ? 'TAP ANYWHERE TO PLAY' : 'PAUSED · TAP PLAY');
    }

    if (btnBgmToggle) {
      const playIcon = btnBgmToggle.querySelector('.icon-bgm-play');
      const pauseIcon = btnBgmToggle.querySelector('.icon-bgm-pause');
      if (playIcon) playIcon.classList.toggle('hidden', state.isPlaying);
      if (pauseIcon) pauseIcon.classList.toggle('hidden', !state.isPlaying);
      btnBgmToggle.setAttribute('aria-label', state.isPlaying ? 'Pause Retro Music' : 'Play Retro Music');
    }
    if (soundControls && typeof soundControls.updateSoundIcon === 'function') {
      soundControls.updateSoundIcon();
    }
  }

  if (hubMusic && cartPlayer) {
    hubMusic.onChange(renderCartPlayer);
    hubMusic.setTrackById(getTopScoreTrackId());
    renderCartPlayer(hubMusic.getState());
    hubMusic.tryAutoPlay();

    if (btnBgmToggle) {
      btnBgmToggle.addEventListener('click', () => {
        userPickedTrack = true;
        hubMusic.toggle();
      });
    }
    if (btnBgmNext) {
      btnBgmNext.addEventListener('click', () => {
        userPickedTrack = true;
        hubMusic.next();
      });
    }
  }
})();
