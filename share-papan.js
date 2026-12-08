/* ================================================
   TAJWID AI — Papan Wrapped online (share-papan.js)
   Logika papan bersama (dipakai index.html, kartu.html,
   papan.html): kunci minggu WIB, urutan papan, kirim
   skor ke Firebase RTDB amogenz-inc, dan tombol
   "Bagikan ke Papan".

   Aturan Bos (8 Des 2026): login Akun AMOGENZ, hanya
   akurasi >= 93% yang tampil, periode mingguan reset
   Senin 00:00 WIB, urutan akurasi lalu skor.
   Satu entri per user per minggu, skor terbaik menang
   (dicek klien dulu; aturan RTDB menegakkannya juga).

   Jalur tulis: RTDB REST PUT (pola My Nahwu web).
   Baca papan: GET publik tanpa auth (butuh rules
   ".read": true di node tajwid_leaderboard — lihat
   firebase-rules-tajwid.json; sebelum rules terbit,
   baca/tulis papan gagal dan UI menampilkannya jujur).

   Kejujuran: skor dihitung di HP dan dilaporkan klien
   — papan percaya laporan HP. Verifikasi server baru
   perlu kalau suatu hari ada hadiah.
   ================================================ */
(function () {
  var RTDB_INC = 'https://amogenz-inc-default-rtdb.asia-southeast1.firebasedatabase.app';
  var THRESHOLD_PCT = 93;
  var MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  /* --- Minggu berjalan (WIB): Senin minggu ini ---
     Kunci = tanggal Senin 'YYYY-MM-DD'. Reset otomatis
     tiap Senin 00:00 WIB karena kunci berganti. */
  function weekKey(now) {
    var d = now || new Date();
    // Geser ke waktu WIB (UTC+7) lalu pakai metode UTC.
    var wib = new Date(d.getTime() + (7 * 60 + d.getTimezoneOffset()) * 60000);
    var dow = wib.getUTCDay(); // 0=Min .. 6=Sab
    var toMonday = (dow + 6) % 7; // hari mundur ke Senin
    var mon = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() - toMonday));
    var y = mon.getUTCFullYear();
    var m = String(mon.getUTCMonth() + 1).padStart(2, '0');
    var day = String(mon.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function mondayDate(key) {
    var p = key.split('-');
    return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  }
  function weekLabel(now) {
    var mon = mondayDate(weekKey(now));
    var sun = new Date(mon.getTime() + 6 * 86400000);
    var d1 = mon.getUTCDate(), d2 = sun.getUTCDate();
    var m1 = mon.getUTCMonth(), m2 = sun.getUTCMonth();
    var y1 = mon.getUTCFullYear(), y2 = sun.getUTCFullYear();
    if (m1 === m2 && y1 === y2) return 'Minggu ' + d1 + '–' + d2 + ' ' + MONTHS_ID[m1] + ' ' + y1;
    if (y1 === y2) return 'Minggu ' + d1 + ' ' + MONTHS_SHORT[m1] + '–' + d2 + ' ' + MONTHS_SHORT[m2] + ' ' + y1;
    return 'Minggu ' + d1 + ' ' + MONTHS_SHORT[m1] + ' ' + y1 + '–' + d2 + ' ' + MONTHS_SHORT[m2] + ' ' + y2;
  }

  /* --- Urutan papan: akurasi tertinggi dulu, lalu skor --- */
  function sortEntries(entries) {
    return entries.slice().sort(function (a, b) {
      if (b.pct !== a.pct) return b.pct - a.pct;
      return b.score - a.score;
    });
  }

  function boardUrl(week) {
    return RTDB_INC + '/tajwid_leaderboard/weeks/' + week + '.json';
  }
  function entryUrl(week, amgzId) {
    return RTDB_INC + '/tajwid_leaderboard/weeks/' + week + '/' + encodeURIComponent(amgzId) + '.json';
  }

  /* --- Baca papan minggu ini (publik, tanpa login) ---
     Mengembalikan {ok:true, entries:[...]} atau
     {ok:false, status} (0=jaringan, 403/401=rules belum terbit). */
  async function loadBoard(week) {
    var w = week || weekKey();
    try {
      var r = await fetch(boardUrl(w));
      if (!r.ok) return { ok: false, status: r.status, week: w };
      var data = await r.json().catch(function () { return null; });
      var entries = [];
      if (data && typeof data === 'object') {
        Object.keys(data).forEach(function (amgzId) {
          var e = data[amgzId];
          if (!e || typeof e !== 'object') return;
          entries.push({
            amgzId: amgzId,
            name: String(e.name || ''),
            username: String(e.username || ''),
            pct: Number(e.pct) || 0,
            score: Number(e.score) || 0,
            correct: Number(e.correct) || 0,
            wrong: Number(e.wrong) || 0,
            total: Number(e.total) || 0,
            lafadz: Number(e.lafadz) || 0,
            pangkat: String(e.pangkat || ''),
            date: String(e.date || ''),
            updatedAt: Number(e.updatedAt) || 0,
          });
        });
      }
      return { ok: true, week: w, entries: sortEntries(entries) };
    } catch (e) {
      return { ok: false, status: 0, week: w };
    }
  }

  /* --- Kirim skor ke papan ---
     result: buildResultData() dari game.js atau data
     'tajwid-last-result' dari kartu.html.
     Status kembali: 'shared' | 'already-best' |
     'below-threshold' | 'not-logged-in' |
     'needs-aksara-account' | 'write-denied' | 'failed'. */
  async function shareResult(result) {
    if (!result || typeof result.pct !== 'number' || result.pct < THRESHOLD_PCT) {
      return { ok: false, status: 'below-threshold' };
    }
    if (!window.TajwidAuth) return { ok: false, status: 'failed' };
    var me = window.TajwidAuth.getIdentity();
    if (!me) return { ok: false, status: 'not-logged-in' };
    var fb;
    try { fb = await window.TajwidAuth.getFirebaseIdToken(); }
    catch (e) { return { ok: false, status: 'failed' }; }
    if (!fb.ok) {
      return { ok: false, status: fb.reason === 'needs-aksara-account' ? 'needs-aksara-account' : 'failed', step: fb.step, http: fb.status };
    }
    var week = weekKey();
    var record = {
      name: me.name || me.username || 'Pejuang Tajwid',
      username: me.username || '',
      pct: Math.round(result.pct),
      score: result.score,
      correct: result.correct,
      wrong: result.wrong,
      total: result.total,
      lafadz: result.lafadz,
      pangkat: result.rank,
      date: result.date,
      updatedAt: Date.now(),
    };
    var put = function (token) {
      return fetch(entryUrl(week, me.amgzId) + '?auth=' + encodeURIComponent(token), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
    };
    try {
      // Baca entri sendiri dulu: hanya tulis bila lebih baik.
      var gr = await fetch(entryUrl(week, me.amgzId));
      if (gr.ok) {
        var cur = await gr.json().catch(function () { return null; });
        if (cur && typeof cur === 'object') {
          var curPct = Number(cur.pct) || 0, curScore = Number(cur.score) || 0;
          if (curPct > record.pct || (curPct === record.pct && curScore >= record.score)) {
            return { ok: true, status: 'already-best', week: week };
          }
        }
      }
      var r = await put(fb.idToken);
      if (r.status === 401) { // ID token basi — refresh lalu coba sekali lagi
        var fb2 = await window.TajwidAuth.getFirebaseIdToken();
        if (fb2.ok) r = await put(fb2.idToken);
      }
      if (!r.ok) {
        if (r.status === 403) return { ok: false, status: 'write-denied', http: 403, week: week };
        return { ok: false, status: 'failed', http: r.status, week: week };
      }
      return { ok: true, status: 'shared', week: week };
    } catch (e) {
      return { ok: false, status: 'failed', http: 0, week: week };
    }
  }

  /* --- Tombol "Bagikan ke Papan" (dipakai layar Hasil + kartu.html) ---
     btn: tombol, note: <p> catatan di bawahnya (boleh null),
     result: data hasil (buildResultData / last-result).
     Keadaan tombol dihitung dari pct + status login; sesudah
     diklik, label + catatan mengikuti hasil kirim.
     Boleh dipanggil ulang (mis. main lagi lalu hasil baru):
     listener dipasang sekali, data terbaru dipakai. */
  var NOTE_TEXT = {
    'shared': 'Kartumu sudah naik ke Papan Wrapped minggu ini.',
    'already-best': 'Skor terbaikmu minggu ini sudah ada di papan.',
    'needs-aksara-account': 'Akun AMOGENZ-mu belum tertaut ke Firebase (butuh akun Aksara sekali saja) — skor belum terkirim.',
    'write-denied': 'Papan belum bisa menerima skor (aturan papan belum terbit). Coba lagi nanti.',
    'failed': 'Gagal mengirim — periksa koneksi lalu coba lagi.',
  };
  function showNote(note, text) {
    if (!note) return;
    note.textContent = text;
    note.style.display = text ? '' : 'none';
  }
  function setShareState(btn) {
    var st = btn._papan;
    if (!st) return;
    var result = st.result;
    var me = window.TajwidAuth ? window.TajwidAuth.getIdentity() : null;
    if (result.pct < THRESHOLD_PCT) {
      btn.disabled = true;
      btn.textContent = 'BUTUH AKURASI ≥ 93% UNTUK PAPAN';
      showNote(st.note, 'Akurasi sesi ini ' + result.pct + '% — capai 93% supaya kartumu bisa naik ke Papan Wrapped.');
    } else if (!me) {
      btn.disabled = false;
      btn.textContent = 'MASUK & BAGIKAN KE PAPAN';
      showNote(st.note, 'Masuk dengan Akun AMOGENZ dulu, lalu bagikan kartumu ke papan.');
    } else {
      btn.disabled = false;
      btn.textContent = 'BAGIKAN KE PAPAN';
      showNote(st.note, '');
    }
  }
  function wireShareButton(btn, note, result) {
    if (!btn || !result) return;
    if (!btn._papan) {
      btn._papan = { result: result, note: note };
      btn.addEventListener('click', async function () {
        var st = btn._papan;
        if (!st || btn.disabled) return;
        if (st.result.pct < THRESHOLD_PCT) return;
        var me = window.TajwidAuth ? window.TajwidAuth.getIdentity() : null;
        if (!me) {
          window.TajwidAuth.startLogin('/kartu.html');
          return;
        }
        btn.disabled = true;
        btn.textContent = 'MENGIRIM…';
        var res = await shareResult(st.result);
        if (res.ok) {
          btn.textContent = 'SUDAH DI PAPAN';
          showNote(st.note, NOTE_TEXT[res.status] || NOTE_TEXT['shared']);
        } else {
          btn.disabled = false;
          btn.textContent = 'BAGIKAN KE PAPAN';
          showNote(st.note, NOTE_TEXT[res.status] || NOTE_TEXT['failed']);
        }
      });
    } else {
      btn._papan.result = result;
      btn._papan.note = note;
    }
    setShareState(btn);
  }

  window.TajwidPapan = {
    THRESHOLD_PCT: THRESHOLD_PCT,
    weekKey: weekKey,
    weekLabel: weekLabel,
    sortEntries: sortEntries,
    loadBoard: loadBoard,
    shareResult: shareResult,
    wireShareButton: wireShareButton,
    RTDB_INC: RTDB_INC,
  };
})();
