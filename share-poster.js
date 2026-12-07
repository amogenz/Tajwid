/* ================================================
   TAJWID AI — Poster Bagikan QHD (1440 x 2560)
   Dipakai index.html (kartu hasil) + kartu.html (Wrapped).
   Desain ala Spotify Wrapped: cover gradien, skor besar,
   pangkat + trofi, grid stat, kutipan, footer brand.
   renderPoster(data) -> Promise<Blob|null> (PNG QHD).
   Data: {score, correct, wrong, total, totalSteps, lafadz,
   totalFase, fase, rank, trophy, date, pct, selesai}
   ================================================ */
(function () {
  var TROPHY = {
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 5H5a3 3 0 0 0 3 4M16 5h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 20h7M10 17h4"/></svg>',
    'medal-gold': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="15" r="5"/><path d="M8.5 10.6 6 3h5l1 5M15.5 10.6 18 3h-5l-1 5"/></svg>',
    'medal-silver': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="15" r="5"/><path d="M8.5 10.6 6 3h5l1 5M15.5 10.6 18 3h-5l-1 5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>'
  };
  var CRESCENT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 13A8 8 0 1 1 11 4a6.5 6.5 0 0 0 9 9z"/></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function buildPoster(d) {
    var fase = d.fase || d.lafadz || 0;
    var totalFase = d.totalFase || 26;
    var totalSteps = d.totalSteps || 156;
    var selesai = d.selesai !== false;
    var badge = selesai ? 'SELESAI' : 'FASE ' + fase + ' DARI ' + totalFase;
    var sub = selesai
      ? 'Satu sesi penuh · ' + totalFase + ' lafadz · ' + totalSteps + ' langkah'
      : 'Fase ' + fase + ' dari ' + totalFase + ' · ' + d.total + ' dari ' + totalSteps + ' langkah — lanjutkan mainmu';
    var trophy = TROPHY[d.trophy] || TROPHY.trophy;

    var el = document.createElement('div');
    el.className = 'share-poster';
    el.innerHTML =
      '<div class="sp-watermark">' + CRESCENT + '</div>' +
      '<div class="sp-top">' +
        '<div class="sp-eyebrow">TAJWID WRAPPED · ' + esc(d.date || '') + '</div>' +
        '<div class="sp-brand">TAJWID AI</div>' +
      '</div>' +
      '<h1 class="sp-title">Rangkuman<br/>Permainanmu</h1>' +
      '<p class="sp-sub">' + esc(sub) + '</p>' +
      '<div class="sp-score">' + Number(d.score || 0).toLocaleString('id-ID') + '</div>' +
      '<div class="sp-score-label">TOTAL SKOR</div>' +
      '<div class="sp-rank-row">' +
        '<div class="sp-trophy">' + trophy + '</div>' +
        '<div><div class="sp-rank">' + esc(d.rank || '') + '</div>' +
        '<div class="sp-badge">' + esc(badge) + '</div></div>' +
      '</div>' +
      '<div class="sp-stats">' +
        '<div class="sp-stat"><small>LAFADZ TUNTAS</small><span>' + (d.lafadz || 0) + '</span></div>' +
        '<div class="sp-stat"><small>AKURASI</small><span>' + (d.pct || 0) + '%</span></div>' +
        '<div class="sp-stat"><small>JAWABAN BENAR</small><span>' + (d.correct || 0) + '</span></div>' +
        '<div class="sp-stat"><small>SALAH</small><span>' + (d.wrong || 0) + '</span></div>' +
      '</div>' +
      '<div class="sp-quote">' +
        '<p class="sp-arabic">خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ</p>' +
        '<p class="sp-translation">&ldquo;Sebaik-baik kalian adalah yang mempelajari Al-Qur&rsquo;an dan mengajarkannya.&rdquo;</p>' +
      '</div>' +
      '<div class="sp-footer"><span>tajwid.amogenz.xyz</span><span>From <b>Amogenz</b></span></div>';
    return el;
  }

  async function renderPoster(data) {
    if (typeof html2canvas === 'undefined') return null;
    var node = buildPoster(data || {});
    document.body.appendChild(node);
    try {
      // Beri font web waktu termuat (terutama Lilita One untuk angka besar).
      if (document.fonts && document.fonts.ready) {
        await Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 1500); })]);
      }
      var canvas = await html2canvas(node, {
        backgroundColor: null, scale: 1, useCORS: true, logging: false,
        width: 1440, height: 2560, windowWidth: 1440, windowHeight: 2560,
      });
      return await new Promise(function (res) { canvas.toBlob(res, 'image/png'); });
    } catch (e) {
      return null;
    } finally {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
  }

  window.TajwidShare = { renderPoster: renderPoster };
})();
