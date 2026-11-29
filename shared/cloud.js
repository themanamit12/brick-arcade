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

  async function fetchLeaderboard(scope = 'total') {
    await init();
    if (!client) return { configured: false, rows: [] };

    if (scope === 'total') {
      const { data, error } = await client
        .from('arcade_total_leaderboard')
        .select('user_id, player_name, avatar_url, total_score')
        .limit(15);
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
      .limit(15);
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
    document.addEventListener('DOMContentLoaded', () => init());
  } else {
    init();
  }
})();
