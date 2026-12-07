/* ================================================
   TAJWID AI — Pengaturan (dipakai index.html + kartu.html)
   Pemilik tunggal logika tema: TajwidTheme.apply(name)
   - set data-theme + localStorage 'tajwid-theme'
   - update meta theme-color
   - sinkronkan SEMUA tombol [data-theme] (pemilih tema di
     Beranda/Jeda/Kartu + pil tema di lembar Pengaturan)
   Juga: buka/tutup lembar Pengaturan, saklar Suara
   (localStorage 'tajwid-sound' = 'on'/'off', dibaca SFX),
   dan hapus kartu poin tersimpan ('tajwid-last-result').
   Muat file ini SEBELUM game.js / skrip halaman.
   ================================================ */
(function () {
  var THEMES = ['terang', 'gelap', 'pekat', 'hitam', 'pixel'];
  var META = { terang: '#faf6ea', gelap: '#0e0f0a', pekat: '#0d0d0c', hitam: '#000000', pixel: '#0a0e1a' };

  function applyTheme(name) {
    if (THEMES.indexOf(name) < 0) name = 'terang';
    document.documentElement.setAttribute('data-theme', name);
    try { localStorage.setItem('tajwid-theme', name); } catch (e) {}
    var meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', META[name]);
    document.querySelectorAll('button[data-theme]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.theme === name);
    });
  }
  window.TajwidTheme = { apply: applyTheme, list: THEMES };

  function syncSound() {
    var off = false;
    try { off = localStorage.getItem('tajwid-sound') === 'off'; } catch (e) {}
    document.querySelectorAll('[data-sound-toggle]').forEach(function (t) {
      t.classList.toggle('off', off);
      t.setAttribute('aria-checked', String(!off));
    });
  }

  function openSettings() {
    var o = document.getElementById('settings-overlay');
    if (o) { o.classList.remove('hidden'); o.classList.add('show'); }
  }
  function closeSettings() {
    var o = document.getElementById('settings-overlay');
    if (o) { o.classList.add('hidden'); o.classList.remove('show'); }
  }
  window.TajwidSettings = { open: openSettings, close: closeSettings };

  document.addEventListener('click', function (e) {
    var opener = e.target.closest('[data-settings-open]');
    if (opener) { openSettings(); return; }
    if (e.target.closest('[data-settings-close]') || e.target.id === 'settings-overlay') { closeSettings(); return; }
    var themeBtn = e.target.closest('button[data-theme]');
    if (themeBtn) { applyTheme(themeBtn.dataset.theme); return; }
    var snd = e.target.closest('[data-sound-toggle]');
    if (snd) {
      try {
        var cur = localStorage.getItem('tajwid-sound');
        localStorage.setItem('tajwid-sound', cur === 'off' ? 'on' : 'off');
      } catch (err) {}
      syncSound();
      return;
    }
    var clr = e.target.closest('[data-clear-result]');
    if (clr) {
      try { localStorage.removeItem('tajwid-last-result'); } catch (err) {}
      clr.textContent = 'Kartu poin dihapus';
      setTimeout(function () { clr.textContent = 'Hapus kartu poin tersimpan'; }, 2000);
    }
  });

  // Init: terapkan tema tersimpan (sama dengan skrip awal di <head>).
  var saved = null;
  try { saved = localStorage.getItem('tajwid-theme'); } catch (e) {}
  applyTheme(THEMES.indexOf(saved) > -1 ? saved : 'terang');
  syncSound();
})();
