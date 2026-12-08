/* ================================================
   TAJWID AI — Halaman Papan Wrapped (papan.js)
   Muat papan minggu berjalan dari RTDB amogenz-inc
   (baca publik, tanpa login) lalu render:
   - label minggu + "reset Senin"
   - panel tamu (kartu Masuk dengan Akun AMOGENZ) atau
     panel masuk ("Kartumu minggu ini" / belum lolos)
   - daftar peringkat (urut akurasi, lalu skor)
   - empty state bila minggu ini belum ada entri
   Bila baca gagal (mis. rules papan belum terbit),
   tampilkan catatan jujur — bukan halaman kosong.
   ================================================ */
(function () {
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rankClass(n) {
    return n === 1 ? 'gold' : n === 2 ? 'silver' : n === 3 ? 'bronze' : '';
  }

  function rowHtml(e, rank, isMe) {
    return '<div class="papan-row' + (isMe ? ' me' : '') + '">' +
      '<div class="papan-rank-num ' + rankClass(rank) + '">' + rank + '</div>' +
      '<div class="papan-who">' +
        '<div class="papan-name">' + esc(e.name || e.username || 'Pejuang Tajwid') +
          (isMe ? ' <span class="papan-tag-kamu">KAMU</span>' : '') + '</div>' +
        '<div class="papan-meta">' + esc(e.pangkat || '') + ' · ' + esc(e.date || '') + '</div>' +
      '</div>' +
      '<div class="papan-score-big"><div class="pct">' + e.pct + '%</div>' +
      '<div class="pts">skor ' + Number(e.score).toLocaleString('id-ID') + '</div></div>' +
    '</div>';
  }

  async function init() {
    var P = window.TajwidPapan;
    if (!P) return;
    $('papan-week-label').textContent = P.weekLabel() + ' · reset Senin';

    var loading = $('papan-loading');
    var me = window.TajwidAuth ? window.TajwidAuth.getIdentity() : null;

    // Panel atas: tamu vs masuk (kartuku diisi sesudah papan dimuat).
    if (me) {
      $('panel-guest').style.display = 'none';
      $('panel-login').style.display = '';
    } else {
      $('panel-guest').style.display = '';
      $('panel-login').style.display = 'none';
    }

    var res = await P.loadBoard();
    if (loading) loading.style.display = 'none';

    if (!res.ok) {
      // Rules papan belum terbit (403) atau jaringan gagal (0):
      // papan tetap tampil dengan catatan jujur.
      var list = $('board-list');
      list.innerHTML = '<div class="papan-threshold"><b>Papan belum bisa dimuat.</b><br />' +
        (res.status === 403 || res.status === 401
          ? 'Aturan papan di server belum terbit — coba lagi nanti.'
          : 'Periksa koneksimu lalu muat ulang halaman ini.') + '</div>';
      return;
    }

    var entries = res.entries || [];
    var myEntry = null, myRank = 0;
    if (me) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].amgzId === me.amgzId) { myEntry = entries[i]; myRank = i + 1; break; }
      }
    }

    if (me) {
      if (myEntry) {
        $('my-card').style.display = '';
        $('my-not-on-board').style.display = 'none';
        var rn = $('my-rank-num');
        rn.textContent = myRank;
        rn.className = 'papan-rank-num ' + rankClass(myRank);
        $('my-name').textContent = myEntry.name || me.name || me.username || 'Pejuang Tajwid';
        $('my-date').textContent = (myEntry.date || '') + ' · Fase ' + (myEntry.lafadz || 0) + '/26';
        $('my-rank').textContent = '★ ' + (myEntry.pangkat || '');
        $('my-pct').textContent = myEntry.pct + '%';
        $('my-score').textContent = 'skor ' + Number(myEntry.score).toLocaleString('id-ID');
      } else {
        $('my-card').style.display = 'none';
        var nb = $('my-not-on-board');
        nb.style.display = '';
        var last = null;
        try { last = JSON.parse(localStorage.getItem('tajwid-last-result') || 'null'); } catch (e) {}
        if (last && typeof last.pct === 'number' && last.pct >= P.THRESHOLD_PCT) {
          $('my-not-on-board-text').textContent =
            'Kartu terakhirmu sudah ' + last.pct + '% — bagikan dari halaman Kartu Poin supaya naik ke papan minggu ini.';
        } else {
          $('my-not-on-board-text').textContent =
            'Main satu sesi dengan akurasi ≥ 93% supaya kartumu naik ke papan.';
        }
      }
    }

    if (!entries.length) {
      $('board-list').innerHTML = '';
      $('board-empty').style.display = '';
      return;
    }
    $('board-empty').style.display = 'none';
    var html = '';
    entries.forEach(function (e, i) {
      html += rowHtml(e, i + 1, !!(me && e.amgzId === me.amgzId));
    });
    $('board-list').innerHTML = html;
  }

  // Tombol masuk di kartu tamu (delegasi auth.js memakai
  // [data-tajwid-login-papan]; tombol ini juga jalan tanpa itu).
  document.addEventListener('click', function (e) {
    if (e.target.closest('#btn-login-papan') && window.TajwidAuth) {
      window.TajwidAuth.startLogin('/papan.html');
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
