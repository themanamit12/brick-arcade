(() => {
  'use strict';

  const GAME_KEYS = [
    'tetrix_best',
    'snake_best',
    'breaker_best',
    'racing_best',
    'shooter_best',
    'tank_best'
  ];

  let client = null;
  let currentUser = null;
  let initPromise = null;
  let syncing = false;
  const cloudCache = Object.create(null);

  function getConfig() {
    const cfg = window.BRICK_ARCADE_CLOUD_CONFIG || {};
    return {
      url: String(cfg.supabaseUrl || '').trim(),
      anonKey: String(cfg.supabaseAnonKey || '').trim()
    };
  }

  function isConfigured() {
    const { url, anonKey } = getConfig();
    return Boolean(url && anonKey && window.supabase && typeof window.supabase.createClient === 'function');
  }

  function sanitizeName(raw, fallback = 'Player') {
    const cleaned = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return cleaned || fallback;
  }

  function sanitizeAvatarUrl(raw) {
    const str = String(raw || '').trim();
    if (!str || str.length > 500) return null;
    try {
      const parsed = new URL(str);
      if (parsed.protocol === 'https:') return parsed.href;
    } catch (_) {
      // Invalid URL
    }
    return null;
  }

  function getPlayerName(user = currentUser) {
    if (!user) return 'Guest';
    const meta = user.user_metadata || {};
    if (meta.player_name) return sanitizeName(meta.player_name);
    if (meta.full_name) return sanitizeName(meta.full_name);
    if (meta.name) return sanitizeName(meta.name);
    if (user.email) return sanitizeName(user.email.split('@')[0]);
    return 'Player';
  }

  function getPlayerAvatar(user = currentUser) {
    if (!user) return null;
    const meta = user.user_metadata || {};
    return sanitizeAvatarUrl(meta.avatar_url || meta.picture);
  }

  function readLocalBest(key) {
    try {
      return parseInt(localStorage.getItem(key) || '0', 10) || 0;
    } catch (_) {
      return 0;
    }
  }

  function writeLocalBest(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch (_) {
      // Ignore storage errors
    }
  }

  function notifyChange() {
    window.dispatchEvent(new CustomEvent('brick-arcade:cloud-change', {
      detail: { user: currentUser, configured: isConfigured(), syncing }
    }));
  }

  async function init() {
    if (initPromise) return initPromise;

    initPromise = (async () => {
      if (!isConfigured()) {
        notifyChange();
        return null;
      }

      const { url, anonKey } = getConfig();
      client = window.supabase.createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });

      const { data } = await client.auth.getSession();
      currentUser = data && data.session ? data.session.user : null;
      notifyChange();

      if (currentUser) {
        await syncAllScores();
      }

      client.auth.onAuthStateChange(async (event, session) => {
        const nextUser = session ? session.user : null;
        const userChanged = (nextUser && nextUser.id) !== (currentUser && currentUser.id);
        currentUser = nextUser;
        notifyChange();

        if (currentUser && (event === 'SIGNED_IN' || userChanged)) {
          await syncAllScores();
        }
      });

      return currentUser;
    })();

    return initPromise;
  }

  async function syncAllScores() {
    if (!client || !currentUser || syncing) return false;
    syncing = true;
    notifyChange();

    try {
      const { data, error } = await client
        .from('arcade_scores')
        .select('game_id, best_score, player_name, avatar_url')
        .eq('user_id', currentUser.id);

      if (error) throw error;

      const cloudMap = Object.create(null);
      const cloudMetaMap = Object.create(null);
      for (const row of data || []) {
        cloudMap[row.game_id] = Number(row.best_score) || 0;
        cloudMetaMap[row.game_id] = {
          name: row.player_name,
          avatar: row.avatar_url || null
        };
        cloudCache[row.game_id] = cloudMap[row.game_id];
      }

      const upserts = [];
      const playerName = getPlayerName(currentUser);
      const avatarUrl = getPlayerAvatar(currentUser);
      const nowIso = new Date().toISOString();

      for (const key of GAME_KEYS) {
        const localVal = readLocalBest(key);
        const cloudVal = cloudMap[key] || 0;
        const merged = Math.max(localVal, cloudVal);
        const prevMeta = cloudMetaMap[key];
        const profileUpdated = Boolean(
          prevMeta && (prevMeta.name !== playerName || (avatarUrl && prevMeta.avatar !== avatarUrl))
        );

        if (merged > localVal) {
          writeLocalBest(key, merged);
        }
        if ((merged > cloudVal && merged > 0) || (merged > 0 && profileUpdated)) {
          cloudCache[key] = merged;
          upserts.push({
            user_id: currentUser.id,
            game_id: key,
            player_name: playerName,
            avatar_url: avatarUrl,
            best_score: merged,
            updated_at: nowIso
          });
        }
      }

      if (upserts.length > 0) {
        const { error: upsertErr } = await client
          .from('arcade_scores')
          .upsert(upserts, { onConflict: 'user_id,game_id' });
        if (upsertErr) throw upsertErr;
      }

      window.dispatchEvent(new CustomEvent('brick-arcade:scores-synced', {
        detail: { user: currentUser }
      }));
      return true;
    } catch (err) {
      console.warn('[ArcadeCloud] sync error:', err && err.message ? err.message : err);
      return false;
    } finally {
      syncing = false;
      notifyChange();
    }
  }

  async function pushBest(gameKey, score) {
    const val = Math.floor(Number(score) || 0);
    if (val <= 0 || !GAME_KEYS.includes(gameKey)) return;

    await init();
    if (!client || !currentUser) return;

    const knownCloud = cloudCache[gameKey] || 0;
    const bestToPush = Math.max(val, knownCloud);
    cloudCache[gameKey] = bestToPush;

    try {
      const { error } = await client
        .from('arcade_scores')
        .upsert({
          user_id: currentUser.id,
          game_id: gameKey,
          player_name: getPlayerName(currentUser),
          avatar_url: getPlayerAvatar(currentUser),
          best_score: bestToPush,
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,game_id' });

      if (error) throw error;
      window.dispatchEvent(new CustomEvent('brick-arcade:score-pushed', {
        detail: { gameKey, score: bestToPush }
      }));
    } catch (err) {
      console.warn('[ArcadeCloud] pushBest error:', err && err.message ? err.message : err);
    }
  }

  async function signInWithPassword(email, password) {
    await init();
    if (!client) throw new Error('Cloud sync is not configured yet.');
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  async function signUpWithPassword(email, password, playerName) {
    await init();
    if (!client) throw new Error('Cloud sync is not configured yet.');
    const cleanName = sanitizeName(playerName, email.split('@')[0]);
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { player_name: cleanName },
        emailRedirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;
    return data;
  }

  async function signInWithGoogle() {
    await init();
    if (!client) throw new Error('Cloud sync is not configured yet.');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;
  }

  async function signOut() {
    if (!client) return;
    await client.auth.signOut();
    currentUser = null;
    for (const k of GAME_KEYS) delete cloudCache[k];
    notifyChange();
  }

  async function fetchLeaderboard(scope = 'total', limit = 15) {
    await init();
    if (!client) return { configured: false, rows: [] };
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 15));

    if (scope === 'total') {
      const { data, error } = await client
        .from('arcade_total_leaderboard')
        .select('user_id, player_name, avatar_url, total_score')
        .limit(safeLimit);
      if (error) throw error;
      return {
        configured: true,
        rows: (data || []).map((r) => ({
          userId: r.user_id,
          name: r.player_name || 'Player',
          avatarUrl: sanitizeAvatarUrl(r.avatar_url),
          score: Number(r.total_score) || 0
        }))
      };
    }

    const { data, error } = await client
      .from('arcade_scores')
      .select('user_id, player_name, avatar_url, best_score')
      .eq('game_id', scope)
      .order('best_score', { ascending: false })
      .limit(safeLimit);
    if (error) throw error;
    return {
      configured: true,
      rows: (data || []).map((r) => ({
        userId: r.user_id,
        name: r.player_name || 'Player',
        avatarUrl: sanitizeAvatarUrl(r.avatar_url),
        score: Number(r.best_score) || 0
      }))
    };
  }

  function makeOverlayAvatar(name, avatarUrl) {
    const fallback = () => {
      const s = document.createElement('span');
      s.className = 'ov-top3-avatar ov-top3-fallback';
      s.textContent = (String(name || 'P').trim()[0] || 'P').toUpperCase();
      return s;
    };
    if (!avatarUrl) return fallback();
    const img = document.createElement('img');
    img.className = 'ov-top3-avatar';
    img.src = avatarUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      if (img.parentNode) img.replaceWith(fallback());
    }, { once: true });
    return img;
  }

  function initOverlayTop3() {
    const card = document.querySelector('.overlay-card[data-top3-key]');
    if (!card) return;
    const gameKey = card.dataset.top3Key;
    if (!gameKey || !GAME_KEYS.includes(gameKey)) return;

    const overlayEl = document.getElementById('game-overlay');
    const badgeEl = document.getElementById('overlay-badge');
    const anchorBtn = document.getElementById('btn-primary-action');

    const box = document.createElement('div');
    box.id = 'overlay-top3';
    box.className = 'overlay-top3 hidden';
    if (anchorBtn && anchorBtn.parentNode === card) {
      card.insertBefore(box, anchorBtn);
    } else {
      card.appendChild(box);
    }

    let cachedRows = [];
    let inflight = false;
    let lastFetchAt = 0;

    function renderPauseTop10(rows, me) {
      box.classList.remove('is-podium');
      const head = document.createElement('div');
      head.className = 'ov-top3-head';
      head.textContent = 'HALL OF FAME · TOP 10';
      box.appendChild(head);

      const list = document.createElement('ul');
      list.className = 'ov-top3-list is-top10';

      rows.slice(0, 10).forEach((row, idx) => {
        const isMe = Boolean(me && row.userId === me.id);
        const li = document.createElement('li');
        li.className = `ov-top3-row rank-${idx + 1}` + (isMe ? ' is-me' : '');

        const left = document.createElement('span');
        left.className = 'ov-top3-left';

        const rk = document.createElement('span');
        rk.className = 'ov-top3-rank';
        rk.textContent = `#${idx + 1}`;

        const av = makeOverlayAvatar(row.name, row.avatarUrl);

        const nm = document.createElement('span');
        nm.className = 'ov-top3-name';
        nm.textContent = row.name;

        left.append(rk, av, nm);

        const sc = document.createElement('span');
        sc.className = 'ov-top3-score';
        sc.textContent = row.score.toLocaleString();

        li.append(left, sc);
        list.appendChild(li);
      });

      box.appendChild(list);
    }

    function renderReadyPodium(rows, me) {
      box.classList.add('is-podium');
      const head = document.createElement('div');
      head.className = 'ov-top3-head';
      head.textContent = 'TOP 3 CHAMPIONS';
      box.appendChild(head);

      const topRows = rows.slice(0, 3);
      const podiumOrder = topRows.length >= 3 ? [1, 0, 2] : (topRows.length === 2 ? [1, 0] : [0]);

      const podium = document.createElement('div');
      podium.className = 'ov-podium';

      podiumOrder.forEach((idx) => {
        const row = topRows[idx];
        if (!row) return;
        const rankNum = idx + 1;
        const isMe = Boolean(me && row.userId === me.id);

        const col = document.createElement('div');
        col.className = `ov-pod-col rank-${rankNum}` + (isMe ? ' is-me' : '');

        const avatarWrap = document.createElement('div');
        avatarWrap.className = 'ov-pod-avatar-wrap';
        if (rankNum === 1) {
          const crown = document.createElement('span');
          crown.className = 'ov-pod-crown';
          crown.setAttribute('aria-hidden', 'true');
          crown.innerHTML = '<svg viewBox="0 0 24 18" fill="currentColor"><path d="M2 15L4 4l5 5 3-7 3 7 5-5 2 11H2z"/></svg>';
          avatarWrap.appendChild(crown);
        }
        const av = makeOverlayAvatar(row.name, row.avatarUrl);
        av.classList.add('ov-pod-avatar');
        avatarWrap.appendChild(av);

        const nm = document.createElement('span');
        nm.className = 'ov-pod-name';
        nm.textContent = row.name;

        const step = document.createElement('div');
        step.className = 'ov-pod-step';
        const rk = document.createElement('span');
        rk.className = 'ov-pod-rank';
        rk.textContent = `#${rankNum}`;
        const sc = document.createElement('span');
        sc.className = 'ov-pod-score';
        sc.textContent = row.score.toLocaleString();
        step.append(rk, sc);

        col.append(avatarWrap, nm, step);
        podium.appendChild(col);
      });

      box.appendChild(podium);
    }

    function renderBox() {
      const isPaused = badgeEl && badgeEl.textContent.trim().toUpperCase() === 'PAUSED';
      if (!cachedRows.length) {
        box.classList.add('hidden');
        return;
      }

      box.innerHTML = '';
      if (isPaused) {
        renderPauseTop10(cachedRows, currentUser);
      } else {
        renderReadyPodium(cachedRows, currentUser);
      }
      box.classList.remove('hidden');
    }

    async function refreshTop3(force = false) {
      if (inflight || !isConfigured()) return;
      const now = Date.now();
      if (!force && lastFetchAt && now - lastFetchAt < 12000) return;
      inflight = true;
      try {
        const { rows } = await fetchLeaderboard(gameKey);
        lastFetchAt = Date.now();
        cachedRows = rows || [];
        renderBox();
      } catch (_) {
        // Keep silent if offline
      } finally {
        inflight = false;
      }
    }

    if (overlayEl && typeof MutationObserver !== 'undefined') {
      new MutationObserver(() => {
        if (!overlayEl.classList.contains('hidden-fade')) {
          renderBox();
          refreshTop3(false);
        }
      }).observe(overlayEl, { attributes: true, attributeFilter: ['class'] });
    }
    if (badgeEl && typeof MutationObserver !== 'undefined') {
      new MutationObserver(renderBox).observe(badgeEl, { childList: true, characterData: true, subtree: true });
    }

    window.addEventListener('brick-arcade:scores-synced', () => refreshTop3(true));
    window.addEventListener('brick-arcade:score-pushed', (e) => {
      if (e && e.detail && e.detail.gameKey === gameKey) refreshTop3(true);
    });
    window.addEventListener('brick-arcade:cloud-change', renderBox);

    refreshTop3(true);
  }

  window.ArcadeCloud = {
    GAME_KEYS,
    isConfigured,
    init,
    getUser: () => currentUser,
    getPlayerName,
    getPlayerAvatar,
    syncAllScores,
    pushBest,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    signOut,
    fetchLeaderboard
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      init();
      initOverlayTop3();
    });
  } else {
    init();
    initOverlayTop3();
  }
})();
