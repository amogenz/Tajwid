/* ================================================
   TAJWID AI — Halaman Profil (profil.js)
   Akun (dari window.TajwidAuth) + Poin & Wrapped
   (kartu ringkas dari localStorage
   'tajwid-last-result' + peringkat minggu ini dari
   loadBoard share-papan.js).
   Mini-stat HANYA dari data nyata: akurasi terbaik
   (maks. kartu lokal vs entri papan) dan peringkat
   minggu ini. TIDAK ada stat "sesi minggu ini" —
   tidak ada log sesi.
   Bila tamu: kartu login CTA. Bila masuk tapi belum
   ada hasil tersimpan: empty state.
   ================================================ */
(function () {
  var $ = function (id) { return document.getElementById(id); };

  function rankClass(n) {
    return n === 1 ? 'gold' : n === 2 ? 'silver' : n === 3 ? 'bronze' : '';
  }
  function readLast() {
    try { return JSON.parse(localStorage.getItem('tajwid-last-result') || 'null'); }
    catch (e) { return null; }
  }

  function readMistakes() {
    try {
      var list = JSON.parse(localStorage.getItem('tajwid-mistakes') || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function fmtWhen(t) {
    try {
      var d = new Date(t);
      return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) +
        ' ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  // Riwayat Salah — dikelompokkan per lafadz+langkah (terbaru dulu),
  // dengan jumlah salah + kapan terakhir salah. Data lokal saja.
  function renderEval() {
    var box = $('pf-eval'), empty = $('pf-eval-empty');
    if (!box || !empty) return;
    var list = readMistakes();
    if (!list.length) {
      box.style.display = 'none';
      empty.style.display = '';
      return;
    }
    empty.style.display = 'none';
    box.style.display = '';
    var groups = [], byKey = {};
    list.forEach(function (m) {
      var key = (m.lafadz || '') + '|' + (m.step || 0);
      if (!byKey[key]) {
        byKey[key] = { lafadz: m.lafadz || '', step: m.step || 0, count: 0, last: 0, correct: m.correct || '', chosen: '' };
        groups.push(byKey[key]);
      }
      var g = byKey[key];
      g.count++;
      if (m.t && m.t >= g.last) { g.last = m.t; g.chosen = m.chosen || ''; g.correct = m.correct || g.correct; }
    });
    groups.sort(function (a, b) { return b.last - a.last; });
    var top = null;
    groups.forEach(function (g) { if (!top || g.count > top.count) top = g; });
    var sum = $('pf-eval-summary');
    sum.textContent = '';
    var b1 = document.createElement('b');
    b1.textContent = list.length;
    sum.appendChild(b1);
    sum.appendChild(document.createTextNode(' jawaban salah · paling sering salah: '));
    var b2 = document.createElement('b');
    b2.textContent = top ? top.lafadz : '—';
    sum.appendChild(b2);
    if (top) sum.appendChild(document.createTextNode(' (' + top.count + '×)'));
    var rows = $('pf-eval-rows');
    rows.innerHTML = '';
    groups.forEach(function (g) {
      var row = document.createElement('div');
      row.className = 'eval-row';
      var word = document.createElement('div');
      word.className = 'eval-word';
      word.textContent = g.lafadz + ' ';
      var sp = document.createElement('span');
      sp.textContent = '· Langkah ' + g.step;
      word.appendChild(sp);
      var det = document.createElement('div');
      det.className = 'eval-detail';
      det.textContent = 'Benar: ' + g.correct + ' · Kamu jawab: ' + g.chosen;
      var meta = document.createElement('div');
      meta.className = 'eval-meta';
      meta.textContent = 'Salah ' + g.count + '× · terakhir ' + fmtWhen(g.last);
      row.appendChild(word);
      row.appendChild(det);
      row.appendChild(meta);
      rows.appendChild(row);
    });
  }

  function init() {
    var me = window.TajwidAuth ? window.TajwidAuth.getIdentity() : null;
    var guest = $('profil-guest'), logged = $('profil-logged');
    if (!me) {
      guest.style.display = '';
      logged.style.display = 'none';
      return;
    }
    guest.style.display = 'none';
    logged.style.display = '';

    $('pf-name').textContent = me.name || me.username || 'Pengguna AMOGENZ';
    $('pf-meta').textContent = (me.username ? '@' + me.username : (me.email || '')) + ' · Akun AMOGENZ';

    renderEval();

    var last = readLast();
    var card = $('pf-my-card'), note = $('pf-not-on-board'), empty = $('pf-empty');
    if (!last) {
      card.style.display = 'none';
      note.style.display = 'none';
      empty.style.display = '';
      return;
    }
    empty.style.display = 'none';
    card.style.display = '';
    var pct = last.total > 0 ? Math.round(last.correct / last.total * 100) : 0;
    $('pf-card-name').textContent = me.name || me.username || 'Pejuang Tajwid';
    $('pf-date').textContent = (last.date || '') + ' · Fase ' + (last.fase || last.lafadz || 0) + '/26';
    $('pf-rank').textContent = '★ ' + (last.rank || '');
    $('pf-pct').textContent = pct + '%';
    $('pf-score').textContent = 'skor ' + Number(last.score || 0).toLocaleString('id-ID');
    $('pf-stat-acc').textContent = pct + '%';
    $('pf-stat-rank').textContent = '—';
    loadBoardRank(me, pct);
  }

  async function loadBoardRank(me, pct) {
    var P = window.TajwidPapan;
    var numEl = $('pf-rank-num'), rankEl = $('pf-stat-rank'),
        accEl = $('pf-stat-acc'), note = $('pf-not-on-board'),
        noteText = $('pf-not-on-board-text');
    if (!P) { note.style.display = ''; noteText.textContent = 'Papan minggu ini belum bisa dimuat — coba lagi nanti.'; return; }
    var res = await P.loadBoard();
    if (!res.ok) {
      note.style.display = '';
      noteText.textContent = 'Papan minggu ini belum bisa dimuat — coba lagi nanti.';
      return;
    }
    var myEntry = null, myRank = 0;
    for (var i = 0; i < res.entries.length; i++) {
      if (res.entries[i].amgzId === me.amgzId) { myEntry = res.entries[i]; myRank = i + 1; break; }
    }
    if (myEntry) {
      numEl.textContent = myRank;
      numEl.className = 'papan-rank-num ' + rankClass(myRank);
      rankEl.textContent = '#' + myRank;
      accEl.textContent = Math.max(pct, myEntry.pct) + '%';
      note.style.display = 'none';
    } else {
      numEl.textContent = '–';
      numEl.className = 'papan-rank-num';
      rankEl.textContent = '—';
      note.style.display = '';
      noteText.textContent = (pct >= P.THRESHOLD_PCT)
        ? 'Kartu terakhirmu sudah ' + pct + '% — bagikan dari halaman Kartu Poin supaya naik ke papan minggu ini.'
        : 'Main satu sesi dengan akurasi ≥ 93% supaya kartumu naik ke papan.';
    }
  }

  // Tombol masuk / keluar (delegasi auth.js TIDAK dipakai di sini
  // supaya sesudah keluar tampilan Profil ikut di-render ulang).
  document.addEventListener('click', function (e) {
    if (e.target.closest('#btn-login-profil') && window.TajwidAuth) {
      window.TajwidAuth.startLogin('/profil.html');
      return;
    }
    if (e.target.closest('#btn-logout-profil') && window.TajwidAuth) {
      window.TajwidAuth.logout();
      init();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
