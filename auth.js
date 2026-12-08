/* ================================================
   TAJWID AI — Akun AMOGENZ (auth.js)
   Login OAuth2 PKCE (S256) ke portal Akun AMOGENZ,
   pola My Nahwu web (nahwu-login.js) yang sudah live:
   - verifier/state di localStorage (tahan pindah tab)
   - tukar code + userinfo di oauth/callback.html
   - refresh token dirotasi, disimpan lokal
   - jembatan Firebase: access token -> firebase-token
     -> signInWithCustomToken -> ID token amogenz-inc
   Identitas = amgz_id (sub dari userinfo), BUKAN email.
   Kunci web Firebase publik by design (sama seperti
   di callback Aksara / My Nahwu yang live).
   Logout lokal saja (seperti Dompet/My Nahwu): tidak
   memanggil /api/oauth/revoke.
   ================================================ */
(function () {
  var ACC = 'https://account.amogenz.xyz';
  var CLIENT_ID = 'tajwid-ai';
  var REDIRECT = 'https://tajwid.amogenz.xyz/oauth/callback.html';
  var FB_API_KEY = 'AIzaSyAeVLZVH7Chlw1utVt2Z9v87jcZxPZZtpk';
  var RTDB_INC = 'https://amogenz-inc-default-rtdb.asia-southeast1.firebasedatabase.app';

  var K = {
    access: 'tajwid_amgz_access',
    refresh: 'tajwid_amgz_refresh',
    expires: 'tajwid_amgz_expires_at',
    id: 'tajwid_amgz_id',
    username: 'tajwid_amgz_username',
    name: 'tajwid_amgz_name',
    email: 'tajwid_amgz_email',
    picture: 'tajwid_amgz_picture',
    linkedAt: 'tajwid_amgz_linked_at',
    fbIdToken: 'tajwid_fb_id_token',
    fbRefresh: 'tajwid_fb_refresh',
    fbExpires: 'tajwid_fb_expires_at',
    fbUid: 'tajwid_fb_uid',
    pkceV: 'tajwid_pkce_v',
    state: 'tajwid_oauth_state',
    returnTo: 'tajwid_oauth_return',
  };

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function randHex(n) {
    var a = new Uint8Array(n);
    crypto.getRandomValues(a);
    var s = '';
    for (var i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, '0');
    return s;
  }

  function getIdentity() {
    var amgzId = lsGet(K.id);
    if (!amgzId) return null;
    return {
      amgzId: amgzId,
      username: lsGet(K.username) || '',
      name: lsGet(K.name) || '',
      email: lsGet(K.email) || '',
      picture: lsGet(K.picture) || '',
      linkedAt: Number(lsGet(K.linkedAt) || 0),
    };
  }

  function clearIdentity() {
    [K.access, K.refresh, K.expires, K.id, K.username, K.name, K.email,
     K.picture, K.linkedAt, K.fbIdToken, K.fbRefresh, K.fbExpires, K.fbUid]
      .forEach(lsDel);
  }

  /* --- Token akses: pakai yang tersimpan bila masih berlaku,
         kalau tidak refresh (rotasi) lewat portal. --- */
  async function getAccessToken() {
    var exp = Number(lsGet(K.expires) || 0);
    var at = lsGet(K.access);
    if (at && Date.now() < exp - 60 * 1000) return at;
    var rt = lsGet(K.refresh);
    if (!rt) return null;
    try {
      var r = await fetch(ACC + '/api/oauth/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: rt, client_id: CLIENT_ID }),
      });
      var t = await r.json().catch(function () { return {}; });
      if (!r.ok || !t.access_token) return null;
      lsSet(K.access, t.access_token);
      if (t.refresh_token) lsSet(K.refresh, t.refresh_token); // dirotasi
      lsSet(K.expires, String(Date.now() + (t.expires_in || 3600) * 1000));
      return t.access_token;
    } catch (e) { return null; }
  }

  /* --- Firebase amogenz-inc: tukar access token -> ID token ---
     Langkah: POST /api/oauth/firebase-token (Bearer access)
       -> custom token -> Identity Toolkit signInWithCustomToken
       -> idToken + refreshToken. ID token disimpan lokal (1 jam);
     refresh via securetoken bila < 60 detik.
     Gagal 404 dari firebase-token = akun AMOGENZ belum tertaut
     ke Firebase (belum pernah buka/buat akun Aksara). */
  async function getFirebaseIdToken() {
    if (!FB_API_KEY || FB_API_KEY.length < 20 || FB_API_KEY.indexOf('AIza') !== 0) {
      return { ok: false, reason: 'firebase-kunci-salah', step: 'konfigurasi', status: 0 };
    }
    var exp = Number(lsGet(K.fbExpires) || 0);
    var cached = lsGet(K.fbIdToken);
    if (cached && Date.now() < exp - 60 * 1000) return { ok: true, idToken: cached };
    var fbRefresh = lsGet(K.fbRefresh);
    if (fbRefresh) {
      try {
        var rr = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FB_API_KEY, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: fbRefresh }),
        });
        var rt2 = await rr.json().catch(function () { return {}; });
        if (rr.ok && rt2.id_token) {
          lsSet(K.fbIdToken, rt2.id_token);
          if (rt2.refresh_token) lsSet(K.fbRefresh, rt2.refresh_token);
          lsSet(K.fbExpires, String(Date.now() + (Number(rt2.expires_in) || 3600) * 1000));
          return { ok: true, idToken: rt2.id_token };
        }
      } catch (e) {}
      lsDel(K.fbIdToken); lsDel(K.fbRefresh); lsDel(K.fbExpires);
    }
    var access = await getAccessToken();
    if (!access) return { ok: false, reason: 'token-akses-kedaluwarsa', step: 'refresh-token-portal', status: 0 };
    var fr, fd = {};
    try {
      fr = await fetch(ACC + '/api/oauth/firebase-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + access },
        body: JSON.stringify({}),
      });
      fd = await fr.json().catch(function () { return {}; });
    } catch (e) {
      return { ok: false, reason: 'firebase-token-gagal', step: 'tukar-token-portal', status: 0 };
    }
    if (!fr.ok) {
      if (fr.status === 404) return { ok: false, reason: 'needs-aksara-account', step: 'tukar-token-portal', status: 404 };
      return { ok: false, reason: 'firebase-token-gagal', step: 'tukar-token-portal', status: fr.status };
    }
    var customToken = fd.firebase_token || fd.customToken;
    if (!customToken) return { ok: false, reason: 'firebase-token-kosong', step: 'tukar-token-portal', status: fr.status };
    var sr, st = {};
    try {
      sr = await fetch(
        'https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + FB_API_KEY,
        {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: customToken, returnSecureToken: true }),
        });
      st = await sr.json().catch(function () { return {}; });
    } catch (e) {
      return { ok: false, reason: 'firebase-signin-gagal', step: 'masuk-firebase', status: 0 };
    }
    if (!sr.ok || !st.idToken) {
      return { ok: false, reason: 'firebase-signin-gagal', step: 'masuk-firebase', status: sr.status, detail: (st.error && st.error.message) || '' };
    }
    lsSet(K.fbIdToken, st.idToken);
    if (st.refreshToken) lsSet(K.fbRefresh, st.refreshToken);
    lsSet(K.fbExpires, String(Date.now() + (Number(st.expiresIn) || 3600) * 1000));
    if (st.localId) lsSet(K.fbUid, st.localId);
    return { ok: true, idToken: st.idToken };
  }

  /* --- Mulai login (PKCE S256 + state, fail-closed di portal) ---
     returnTo: path absolut yang diizinkan ('/papan.html',
     '/kartu.html', '/profil.html', '/index.html'); default '/papan.html'. */
  var ALLOWED_RETURN = ['/papan.html', '/kartu.html', '/profil.html', '/index.html', '/'];
  async function startLogin(returnTo) {
    if (ALLOWED_RETURN.indexOf(returnTo) < 0) returnTo = '/papan.html';
    if (!window.crypto || !crypto.subtle) {
      alert('Login butuh koneksi aman (HTTPS). Coba lagi dari tajwid.amogenz.xyz.');
      return;
    }
    try {
      var verifier = randHex(32);
      var state = randHex(16);
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      var challenge = btoa(String.fromCharCode.apply(null, new Uint8Array(buf)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      lsSet(K.pkceV, verifier);
      lsSet(K.state, state);
      lsSet(K.returnTo, returnTo);
      var params = new URLSearchParams({
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT,
        response_type: 'code',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        scope: 'openid profile email',
        state: state,
      });
      location.href = ACC + '/api/oauth/authorize?' + params.toString();
    } catch (e) {
      alert('Gagal memulai login. Coba lagi.');
    }
  }

  function logout() {
    clearIdentity();
    renderAccountUI();
  }

  /* --- Bagian Akun di lembar Pengaturan (diisi dari identitas lokal) --- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function renderAccountUI() {
    var boxes = document.querySelectorAll('#settings-account');
    if (!boxes.length) return;
    var me = getIdentity();
    boxes.forEach(function (box) {
      if (!me) {
        box.innerHTML =
          '<div class="settings-account-row">' +
            '<div class="t"><b>Belum masuk</b><small>Masuk untuk mengirim skor ke Papan Wrapped</small></div>' +
            '<button type="button" class="settings-account-btn primary" data-tajwid-login>Masuk</button>' +
          '</div>';
      } else {
        box.innerHTML =
          '<div class="settings-account-row">' +
            '<div class="t"><b>' + esc(me.name || me.username || 'Pengguna AMOGENZ') + '</b>' +
            '<small>' + (me.username ? '@' + esc(me.username) : esc(me.email)) + '</small></div>' +
            '<button type="button" class="settings-account-btn" data-tajwid-logout>Keluar</button>' +
          '</div>';
      }
    });
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-tajwid-login]')) {
      var here = location.pathname;
      if (ALLOWED_RETURN.indexOf(here) < 0) here = '/papan.html';
      startLogin(here);
      return;
    }
    if (e.target.closest('[data-tajwid-logout]')) { logout(); return; }
    if (e.target.closest('[data-tajwid-login-papan]')) { startLogin('/papan.html'); return; }
  });

  // Lembar Pengaturan (tempat #settings-account tinggal) ada di
  // akhir body, SESUDAH tag script ini — render sesudah DOM
  // selesai diparse, bukan saat file ini dieksekusi.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAccountUI);
  } else {
    renderAccountUI();
  }

  window.TajwidAuth = {
    startLogin: startLogin,
    getIdentity: getIdentity,
    getAccessToken: getAccessToken,
    getFirebaseIdToken: getFirebaseIdToken,
    logout: logout,
    renderAccountUI: renderAccountUI,
    isLoggedIn: function () { return !!getIdentity(); },
    CLIENT_ID: CLIENT_ID,
    REDIRECT: REDIRECT,
    RTDB_INC: RTDB_INC,
  };
})();
