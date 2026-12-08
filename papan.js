/* ================================================
   TAJWID AI — Halaman Papan Wrapped (papan.js)
   Muat papan minggu berjalan dari RTDB amogenz-inc
   (baca publik, tanpa login) lalu render:
   - label minggu + "reset Senin"
   - panel tamu (kartu Masuk dengan Akun AMOGENZ)
     bila belum masuk; papan murni publik — kartu
     personal TIDAK tampil di sini (adanya di Profil)
   - daftar peringkat (urut akurasi, lalu skor),
     baris sendiri ditandai .me + tag KAMU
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

    // Kartu Masuk hanya untuk tamu; yang sudah masuk langsung lihat papan.
    $('panel-guest').style.display = me ? 'none' : '';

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
