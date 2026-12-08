// ================================================
//  TAJWID AI — AMOGENZ
//  game.js — Main Game Controller
// ================================================

// DB TAJWID — SELALU FRESH: diimpor dinamis dengan ?v=Date.now() supaya
// tiap buka halaman memakai DB terbaru dari server, tanpa perlu naikkan
// ?v= manual tiap edit DB (pelajaran 8 Des 2026: edit DB kebaca lama
// karena impor statis tanpa versi). DB cuma ~56 KB, jadi unduh ulang
// tiap load masih ringan. DB hanya dipakai di Game.init(), bukan saat load.
const { AMOGENZ_DB_TAJWID } = await import('./amogenzdb-tajwid.js?v=' + Date.now());

// ---- PIXEL SOUND ENGINE ----
const SFX = (() => {
  const ac = window._ac;
  const play = (freq, type, dur, vol = 0.18, detune = 0) => {
    if (!ac) return;
    if (typeof localStorage !== 'undefined' && localStorage.getItem('tajwid-sound') === 'off') return;
    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain); gain.connect(ac.destination);
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (detune) osc.detune.setValueAtTime(detune, ac.currentTime);
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      osc.start(ac.currentTime);
      osc.stop(ac.currentTime + dur);
    } catch (e) {}
  };
  return {
    click: () => play(440, 'square', 0.06, 0.10),
    correct: () => {
      play(523, 'square', 0.12, 0.15);
      setTimeout(() => play(659, 'square', 0.12, 0.15), 80);
      setTimeout(() => play(784, 'square', 0.15, 0.15), 160);
    },
    wrong: () => {
      play(220, 'sawtooth', 0.15, 0.12);
      setTimeout(() => play(180, 'sawtooth', 0.15, 0.12), 100);
    },
    next: () => play(330, 'square', 0.09, 0.10),
    complete: () => {
      [523, 587, 659, 784, 880].forEach((f, i) =>
        setTimeout(() => play(f, 'square', 0.18, 0.14), i * 80));
    },
    start: () => {
      [220, 330, 440].forEach((f, i) =>
        setTimeout(() => play(f, 'triangle', 0.2, 0.14), i * 60));
    },
  };
})();

// ---- STARFIELD ----
(() => {
  const canvas = document.getElementById('starfield');
  const ctx = canvas.getContext('2d');
  let stars = [];
  const resize = () => {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    stars = Array.from({ length: 80 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() < 0.1 ? 2 : 1,
      speed: 0.08 + Math.random() * 0.15,
      blink: Math.random() * Math.PI * 2,
    }));
  };
  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const t = performance.now() / 1000;
    for (const s of stars) {
      const alpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 0.8 + s.blink));
      ctx.fillStyle = `rgba(160,200,255,${alpha})`;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
      s.y += s.speed;
      if (s.y > canvas.height) { s.y = 0; s.x = Math.random() * canvas.width; }
    }
    requestAnimationFrame(draw);
  };
  window.addEventListener('resize', resize);
  resize(); draw();
})();

// ---- UTILITY ----
const $ = id => document.getElementById(id);
const shuffle = arr => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- TAB BAR BAWAH (Beranda / Main / Kartu Poin) ----
const TAB_FOR_SCREEN = { splash: 'beranda', howto: 'beranda', game: 'main', pause: 'main', result: 'main' };
function updateTabbar(screenId) {
  const tab = TAB_FOR_SCREEN[screenId] || 'beranda';
  document.querySelectorAll('.tabbar-item').forEach(el => {
    el.classList.toggle('active', el.dataset.tab === tab);
  });
}

// ---- SCREEN MANAGER ----
const Screens = {
  current: 'splash',
  go(id) {
    document.querySelectorAll('.screen').forEach(s => {
      s.classList.remove('active');
    });
    const next = document.getElementById('screen-' + id);
    if (next) {
      next.classList.add('active');
      // scroll to top
      next.scrollTop = 0;
    }
    this.current = id;
    updateTabbar(id);
  }
};

// ---- GAME STATE ----
const State = {
  queue: [],          // flat list of {word, steps[], potongan}
  qIndex: 0,          // current question group index
  stepIndex: 0,       // current step 0-5
  score: 0,
  correct: 0,
  wrong: 0,
  combo: 0,
  totalSteps: 0,
  stepsPlayed: 0,
  locked: false,      // prevent double-tap
  milestoneCorrect: 0,   // correct count within current 6-step block
  milestoneWrong: 0,     // wrong count within current 6-step block
  faseStartScore: 0,     // skor saat fase (lafadz) ini dimulai
  lastChosen: null,      // jawaban user di langkah terakhir (untuk Lapor)
  lastOptions: null,     // opsi tampil (sudah diacak) di langkah terakhir

  init() {
    // Flatten DB into queue: each lafadz as one unit with its steps
    const items = [];
    for (const potongan of AMOGENZ_DB_TAJWID) {
      for (const lafadz of potongan.analysis) {
        const stepsArr = Object.values(lafadz.steps); // steps 1-6
        items.push({
          word: lafadz.word,
          teks_potongan: potongan.teks_potongan,
          steps: stepsArr,
        });
      }
    }
    this.queue = shuffle(items);
    this.qIndex = 0;
    this.stepIndex = 0;
    this.score = 0;
    this.correct = 0;
    this.wrong = 0;
    this.combo = 0;
    this.stepsPlayed = 0;
    this.totalSteps = this.queue.reduce((s, q) => s + q.steps.length, 0);
    this.locked = false;
    this.milestoneCorrect = 0;
    this.milestoneWrong = 0;
    this.faseStartScore = 0;
  },

  get currentItem() { return this.queue[this.qIndex]; },
  get currentStep() { return this.currentItem?.steps[this.stepIndex]; },
  get isLastStep()  { return this.stepIndex >= this.currentItem?.steps.length - 1; },
  get isLastItem()  { return this.qIndex >= this.queue.length - 1; },
};

// ---- IKON SVG (ganti emoji di UI dinamis) ----
const ICO = {
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.2 6.6.8-4.8 4.6 1.2 6.6L12 17l-5.9 3.2 1.2-6.6L2.5 9l6.6-.8z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>',
};

// ---- UI HELPERS ----
function updateHUD() {
  const pct = State.totalSteps > 0
    ? (State.stepsPlayed / State.totalSteps) * 100 : 0;
  $('progress-fill').style.width = pct + '%';
  $('progress-label').textContent = `${State.stepsPlayed} / ${State.totalSteps}`;
  $('score-val').textContent = State.score;
}

function animateScore(from, to) {
  const el = $('score-val');
  const dur = 400;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = Math.round(from + (to - from) * t);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function showComboFlash(html) {
  const el = $('combo-flash');
  el.innerHTML = html;
  el.classList.remove('pop');
  void el.offsetWidth; // reflow
  el.classList.add('pop');
}

// ---- RENDER STEP ----
function renderStep() {
  const item = State.currentItem;
  const step = State.currentStep;
  if (!item || !step) return;

  // Arabic word
  $('arabic-word').textContent = item.word;

  // Step badge
  $('step-num').textContent = State.stepIndex + 1;

  // Question card animate
  const qcard = $('q-card');
  qcard.classList.remove('card-enter');
  void qcard.offsetWidth;
  qcard.classList.add('card-enter');
  $('question-text').textContent = step.question;

  // Shuffle options
  const opts = shuffle([...step.options]);
  const area = $('options-area');
  area.innerHTML = '';
  const letters = ['A', 'B', 'C', 'D'];
  opts.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn';
    btn.style.animationDelay = `${i * 50}ms`;
    btn.innerHTML = `<span class="opt-letter">${letters[i]}.</span> ${opt}`;
    btn.addEventListener('click', () => handleAnswer(opt, step.correct, step.explanation, opts));
    area.appendChild(btn);
    // stagger entrance
    btn.style.opacity = '0';
    btn.style.transform = 'translateX(-12px)';
    setTimeout(() => {
      btn.style.transition = 'opacity 180ms ease, transform 180ms ease';
      btn.style.opacity = '1';
      btn.style.transform = 'translateX(0)';
    }, 80 + i * 60);
  });

  // Hide feedback pop-up (bila masih terbuka dari langkah sebelumnya)
  hideFeedback();
  State.locked = false;
  // Reset data laporan langkah ini supaya tidak bocor ke langkah berikut
  State.lastChosen = null;
  State.lastOptions = null;
}

// ---- RIWAYAT SALAH (evaluasi di Profil) ----
// Hanya jawaban salah yang dicatat, terbaru dulu, cap 100 entri.
function recordMistake(item, step, stepNum, chosen, correct) {
  try {
    if (!item || !step) return;
    const list = JSON.parse(localStorage.getItem('tajwid-mistakes') || '[]');
    if (!Array.isArray(list)) return;
    list.unshift({
      t: Date.now(),
      lafadz: item.word || '',
      step: stepNum,
      question: step.question || '',
      correct: correct,
      chosen: chosen,
    });
    localStorage.setItem('tajwid-mistakes', JSON.stringify(list.slice(0, 100)));
  } catch (e) { /* riwayat gagal tersimpan: game tetap jalan */ }
}

function hideFeedback() {
  const ov = $('feedback-overlay');
  if (!ov) return;
  ov.classList.remove('show');
  ov.classList.add('hidden');
}

// ---- HANDLE ANSWER ----
async function handleAnswer(chosen, correct, explanation, allOpts) {
  if (State.locked) return;
  State.locked = true;
  SFX.click();

  const isCorrect = chosen === correct;
  State.stepsPlayed++;
  State.lastChosen = chosen;
  State.lastOptions = allOpts;

  // Find and mark buttons
  const btns = $('options-area').querySelectorAll('.opt-btn');
  btns.forEach(btn => {
    const txt = btn.textContent.substring(3); // strip "A. "
    btn.disabled = true;
    if (txt === correct) {
      btn.classList.add('correct');
    } else if (txt === chosen && !isCorrect) {
      btn.classList.add('wrong');
    } else {
      btn.classList.add('pixel-btn--disabled');
    }
  });

  if (isCorrect) {
    State.correct++;
    State.milestoneCorrect++;
    State.combo++;
    const pts = 10 + (State.combo >= 3 ? 5 : 0); // combo bonus
    const oldScore = State.score;
    State.score += pts;
    SFX.correct();
    animateScore(oldScore, State.score);

    if (State.combo >= 3) {
      showComboFlash(ICO.bolt + ` COMBO ×${State.combo}  +${pts}pts`);
    } else {
      showComboFlash(`+${pts} PTS ` + ICO.check);
    }
  } else {
    State.wrong++;
    State.milestoneWrong++;
    State.combo = 0;
    SFX.wrong();
    showComboFlash(ICO.cross + ' SALAH');
  }

  updateHUD();

  // Catat jawaban salah untuk Riwayat Salah di Profil
  if (!isCorrect) recordMistake(State.currentItem, State.currentStep, State.stepIndex + 1, chosen, correct);

  // Show feedback pop-up di tengah layar (ala My Nahwu)
  const ov = $('feedback-overlay');
  const icon = $('expl-icon');
  icon.className = 'fb-icon ' + (isCorrect ? 'correct' : 'wrong');
  icon.innerHTML = isCorrect ? ICO.check : ICO.cross;
  const title = $('expl-title');
  title.className = 'fb-title ' + (isCorrect ? 'correct' : 'wrong');
  title.textContent = isCorrect ? 'BENAR!' : 'KURANG TEPAT!';
  $('expl-text').textContent = explanation;
  ov.classList.remove('hidden');
  requestAnimationFrame(() => ov.classList.add('show'));
}

// ---- NEXT STEP / NEXT ITEM ----
function advance() {
  SFX.next();
  hideFeedback();
  const item = State.currentItem;

  if (!State.isLastStep) {
    // next step in same lafadz
    State.stepIndex++;
    renderStep();
  } else {
    // end of lafadz steps — show milestone popup
    const mCorrect = State.milestoneCorrect;
    const mWrong = State.milestoneWrong;
    const wordLabel = item.word || '';

    // Reset milestone counters for next block
    State.milestoneCorrect = 0;
    State.milestoneWrong = 0;

    if (!State.isLastItem) {
      showMilestone(mCorrect, mWrong, wordLabel, () => {
        State.qIndex++;
        State.stepIndex = 0;
        transitionCard(() => renderStep());
      }, false);
    } else {
      // GAME OVER — show milestone then result
      showMilestone(mCorrect, mWrong, wordLabel, () => {
        showResult();
      }, true);
    }
  }
}

function transitionCard(cb) {
  const card = $('q-card');
  const arabic = $('arabic-word');
  card.style.transition = 'opacity 200ms, transform 200ms';
  arabic.style.transition = 'opacity 200ms, transform 200ms';
  card.style.opacity = '0';
  card.style.transform = 'translateY(-12px)';
  arabic.style.opacity = '0';
  arabic.style.transform = 'translateY(-8px)';

  setTimeout(() => {
    cb();
    card.style.transition = 'opacity 220ms, transform 220ms';
    arabic.style.transition = 'opacity 220ms, transform 220ms';
    card.style.opacity = '1';
    card.style.transform = 'translateY(0)';
    arabic.style.opacity = '1';
    arabic.style.transform = 'translateY(0)';
  }, 220);
}

// ---- LAPORKAN SOAL (pola My Nahwu: pratinjau -> salin -> DM IG @nahwuos) ----
let generatedReportText = '';
function openReportModal() {
  const item = State.currentItem;
  const step = State.currentStep;
  if (!item || !step) return;
  const letters = ['A', 'B', 'C', 'D'];
  // Opsi diambil dari tombol yang sedang tampil (urutan acak yang dilihat user),
  // bukan dari data langkah terakhir — supaya laporan benar walau diketuk sebelum menjawab.
  const shownOpts = Array.from(document.querySelectorAll('#options-area .opt-btn'))
    .map(b => b.textContent.replace(/^[A-D]\.\s*/, '').trim()).filter(Boolean);
  const opts = shownOpts.length ? shownOpts : (step.options || []);
  const optsText = opts.map((o, i) => `${letters[i]}. ${o}`).join('\n');
  // Sebelum menjawab, jawaban benar disembunyikan supaya pratinjau tidak membocorkan kunci.
  const answered = State.locked;
  generatedReportText =
    'LAPORAN SOAL — TAJWID AI\n' +
    '----------------------------------\n' +
    `Lafadz: ${item.word} (Fase ${State.qIndex + 1} dari ${State.queue.length})\n` +
    `Langkah: ${State.stepIndex + 1}/6\n` +
    `Pertanyaan: ${step.question}\n` +
    `Opsi:\n${optsText}\n` +
    `Jawaban benar: ${answered ? step.correct : '—'}\n` +
    `Jawaban saya: ${answered ? (State.lastChosen || '-') : '(belum dijawab)'}\n` +
    '----------------------------------\n' +
    'Dikirim dari Tajwid AI (tajwid.amogenz.xyz)';
  $('report-preview-text').textContent = generatedReportText;
  const overlay = $('report-overlay');
  overlay.classList.remove('hidden');
  overlay.classList.add('show');
}
function closeReportModal() {
  const overlay = $('report-overlay');
  overlay.classList.remove('show');
  overlay.classList.add('hidden');
}
async function executeSendReport() {
  if (!generatedReportText) return;
  // Salin otomatis ke clipboard HP user
  try {
    await navigator.clipboard.writeText(generatedReportText);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = generatedReportText;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e2) {}
    ta.remove();
  }
  showComboFlash(ICO.check + ' LAPORAN DISALIN');
  closeReportModal();
  // Direct ke DM Instagram @nahwuos — user tinggal tempel (paste) laporannya
  setTimeout(() => { window.open('https://ig.me/m/nahwuos', '_blank'); }, 400);
}

// ---- CARD FASE (setiap selesai 1 lafadz / 6 langkah) ----
// Menggantikan popup milestone lama: kartu ala kartu poin My Nahwu.
function showMilestone(correct, wrong, word, onNext, isLast) {
  const total = correct + wrong;
  SFX.complete();

  // Tentukan pangkat & pesan (logika lama dipertahankan)
  let pangkat, pesan, starCount;

  if (wrong === 0) {
    // Semua benar
    pangkat = 'SENIOR';
    starCount = 6;
    const pesanSenior = [
      'Luar biasa! Kamu kuasai semua langkah tanpa satu pun salah. Terus pertahankan!',
      'Sempurna! Otakmu kayak hafidz sejati. MasyaAllah!',
      'Wah, 6/6 benar! Kamu ini calon ulama nih, serius deh!',
      'Mantap jiwa! Zero mistake, full marks. Jangan berhenti belajar!',
    ];
    pesan = pesanSenior[Math.floor(Math.random() * pesanSenior.length)];

  } else if (correct >= wrong) {
    // Lebih banyak benar (atau sama)
    pangkat = 'PELAJAR';
    starCount = Math.max(1, correct);
    const pesanPelajar = [
      `${correct} benar dari ${total}. Bagus! Tapi masih ada ruang untuk naik level. Ayo ulangi yang salah!`,
      'Progress yang bagus! Ilmu tajwid butuh proses, dan kamu sudah di jalur yang tepat.',
      'Keren, kamu sudah lebih paham dari sebelumnya. Keep going, jangan nyerah!',
      'Salah itu wajar, yang penting mau belajar lagi. Semangat terus!',
    ];
    pesan = pesanPelajar[Math.floor(Math.random() * pesanPelajar.length)];

  } else {
    // Lebih banyak salah
    pangkat = 'PERLU BELAJAR LAGI';
    starCount = Math.max(0, correct);
    const pesanBelajar = [
      'Hadeuhh... belajar lagi aja dulu yaa! Tapi tenang, setiap ulama juga pernah jadi pemula kok.',
      'Wkwkwk, masih banyak yang meleset nih. Tapi semangat! Ulangi dan pasti bisa!',
      'Jangan galau, ini namanya proses belajar! Baca lagi materinya, terus coba lagi ya.',
      'Hmm, kayaknya tajwidnya perlu di-review nih. Tapi yang penting udah mau coba!',
    ];
    pesan = pesanBelajar[Math.floor(Math.random() * pesanBelajar.length)];
  }

  // Isi kartu fase
  const faseScore = State.score - (State.faseStartScore || 0);
  $('phase-sub').textContent = `Fase ${State.qIndex + 1} dari ${State.queue.length} · dari AMOGENZ`;
  $('phase-word').textContent = word;
  $('phase-pangkat').textContent = pangkat;
  $('phase-correct').textContent = correct;
  $('phase-wrong').textContent = wrong;
  $('phase-score').textContent = '+' + faseScore;
  $('phase-pesan').textContent = pesan;
  // Simpan progres sekarang juga — kartu poin sudah ada walau sesi belum selesai.
  saveProgress();

  // Bintang SVG (6 buah, yang menyala = starCount)
  const starsEl = $('phase-stars');
  starsEl.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('span');
    s.className = 'phase-star' + (i < starCount ? ' lit' : '');
    s.innerHTML = ICO.star;
    starsEl.appendChild(s);
  }

  // Tombol: fase terakhir -> LIHAT KARTU POIN (data hasil disimpan dulu),
  // fase biasa -> LANJUT. Fase terakhir juga menampilkan tombol
  // BAGIKAN KE PAPAN (hasil sesi sudah lengkap di sini).
  const btnNext = $('btn-phase-next');
  const btnKartu = $('btn-phase-kartu');
  const btnPapan = $('btn-phase-papan');
  const notePapan = $('phase-papan-note');
  btnNext.style.display = isLast ? 'none' : '';
  btnKartu.style.display = isLast ? '' : 'none';
  btnPapan.style.display = isLast ? '' : 'none';
  if (!isLast && notePapan) notePapan.style.display = 'none';
  if (isLast && window.TajwidPapan) {
    window.TajwidPapan.wireShareButton(btnPapan, notePapan, buildResultData());
  }

  // Tampilkan overlay
  const overlay = $('milestone-overlay');
  overlay.classList.remove('hidden');
  overlay.classList.add('show');

  // Tombol lanjut (clone agar listener lama tidak menumpuk)
  const newBtnNext = btnNext.cloneNode(true);
  btnNext.parentNode.replaceChild(newBtnNext, btnNext);
  newBtnNext.addEventListener('click', () => {
    SFX.click();
    overlay.classList.remove('show');
    overlay.classList.add('hidden');
    State.faseStartScore = State.score;
    onNext();
  });

  // Tombol kartu poin di fase terakhir: simpan hasil dulu, lalu pindah halaman
  const newBtnKartu = btnKartu.cloneNode(true);
  btnKartu.parentNode.replaceChild(newBtnKartu, btnKartu);
  newBtnKartu.addEventListener('click', () => {
    SFX.click();
    saveLastResult();
  });
}

// ---- DATA HASIL (dipakai kartu poin + halaman Wrapped) ----
function buildResultData() {
  const total = State.correct + State.wrong;
  const pct = total > 0 ? (State.correct / total) * 100 : 0;
  const pctRound = Math.round(pct);
  let rank = '';
  let trophy = '';
  if (pct >= 90) { rank = 'HAFIDZ MUDA'; trophy = 'trophy'; }
  else if (pct >= 75) { rank = 'MAHIR'; trophy = 'medal-gold'; }
  else if (pct >= 60) { rank = 'BERKEMBANG'; trophy = 'medal-silver'; }
  else               { rank = 'TERUS BERLATIH'; trophy = 'book'; }

  const dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  return {
    score: State.score, correct: State.correct, wrong: State.wrong, total,
    lafadz: State.queue.length, rank, trophy, date: dateStr, pct: pctRound,
    fase: State.queue.length, totalFase: State.queue.length,
    totalSteps: State.totalSteps, selesai: true,
  };
}
function saveLastResult() {
  try { localStorage.setItem('tajwid-last-result', JSON.stringify(buildResultData())); } catch (e) {}
}

// ---- PROGRES PER FASE (kartu sudah ada walau sesi belum selesai) ----
// Dipanggil tiap card fase tampil: kartu poin di kartu.html langsung
// menunjukkan progres ("Fase X dari 26") tanpa menunggu 156 langkah.
function saveProgress() {
  try {
    const total = State.correct + State.wrong;
    const pct = total > 0 ? Math.round((State.correct / total) * 100) : 0;
    let rank = '';
    let trophy = '';
    if (pct >= 90) { rank = 'HAFIDZ MUDA'; trophy = 'trophy'; }
    else if (pct >= 75) { rank = 'MAHIR'; trophy = 'medal-gold'; }
    else if (pct >= 60) { rank = 'BERKEMBANG'; trophy = 'medal-silver'; }
    else               { rank = 'TERUS BERLATIH'; trophy = 'book'; }
    const dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    localStorage.setItem('tajwid-last-result', JSON.stringify({
      score: State.score, correct: State.correct, wrong: State.wrong, total,
      lafadz: State.qIndex + 1, rank, trophy, date: dateStr, pct,
      fase: State.qIndex + 1, totalFase: State.queue.length,
      totalSteps: State.totalSteps, selesai: false,
    }));
  } catch (e) {}
}

function showResult() {
  SFX.complete();
  const result = buildResultData();
  saveLastResult();

  // Isi kartu poin (ala My Nahwu)
  $('kp-date').textContent = result.date;
  $('kp-rank').innerHTML = ICO.star + ' ' + result.rank;
  $('kp-score').textContent = 'SKOR ' + result.score.toLocaleString('id-ID');
  $('kp-lafadz').textContent = result.lafadz;
  $('kp-accuracy').textContent = result.pct + '%';
  $('kp-correct').textContent = result.correct;
  $('kp-wrong').textContent = result.wrong;
  // Bagikan ke Papan Wrapped (butuh login Akun AMOGENZ + akurasi >= 93%).
  if (window.TajwidPapan) {
    window.TajwidPapan.wireShareButton($('btn-share-papan'), $('papan-share-note'), result);
  }
  Screens.go('result');
}

// ---- BAGIKAN KARTU POIN (render kartu jadi PNG) ----
async function shareCard() {
  const btn = $('btn-share-card');
  const total = State.correct + State.wrong;
  const pct = total > 0 ? Math.round(State.correct / total * 100) : 0;
  const rank = ($('kp-rank') && $('kp-rank').textContent) || '';
  const shareText =
    '🕌 TAJWID AI — AMOGENZ\n\n' +
    '★ Pangkat: ' + rank.replace(/^★\s*/, '') + '\n' +
    'Skor: ' + State.score.toLocaleString('id-ID') + '\n' +
    '✅ Benar: ' + State.correct + '/' + total + '  ❌ Salah: ' + State.wrong + '\n' +
    'Akurasi: ' + pct + '%\n\n' +
    '🔗 Coba juga di tajwid.amogenz.xyz';

  if (btn) btn.textContent = 'Proses...';
  try {
    // Poster QHD 1440x2560 (ala Spotify Wrapped), bukan screenshot kartu web.
    if (window.TajwidShare) {
      const blob = await window.TajwidShare.renderPoster(buildResultData());
      if (blob) {
        const file = new File([blob], 'tajwid-ai-kartu-poin.png', { type: 'image/png' });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Tajwid AI — Kartu Poin', text: shareText, files: [file] });
          if (btn) btn.innerHTML = ICO.share + 'BAGIKAN KARTU';
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'tajwid-ai-kartu-poin.png'; a.click();
        URL.revokeObjectURL(url);
        if (btn) btn.innerHTML = ICO.share + 'BAGIKAN KARTU';
        return;
      }
    }
  } catch (e) {}

  if (navigator.share) {
    try { await navigator.share({ title: 'Tajwid AI', text: shareText }); }
    catch (e) {}
  } else {
    try {
      await navigator.clipboard.writeText(shareText);
      alert('✅ Hasil disalin ke clipboard!');
    } catch (e) { alert(shareText); }
  }
  if (btn) btn.innerHTML = ICO.share + 'BAGIKAN KARTU';
}

// ---- PAUSE / RESUME ----
function pauseGame() {
  $('pause-score-val').textContent = State.score;
  Screens.go('pause');
}
function resumeGame() {
  Screens.go('game');
}

// ---- START GAME ----
function startGame() {
  // Cabut penanda autostart (?main=1) supaya Beranda nanti tampil normal.
  document.documentElement.removeAttribute('data-autostart');
  SFX.start();
  State.init();
  updateHUD();
  Screens.go('game');
  // scroll card stage to top
  setTimeout(() => {
    document.querySelector('.card-stage').scrollTop = 0;
    renderStep();
  }, 50);
}

// ---- EVENT LISTENERS ----
$('btn-start').addEventListener('click', () => {
  SFX.click();
  startGame();
});
$('btn-info').addEventListener('click', () => {
  SFX.click();
  Screens.go('howto');
});
$('btn-howto-close').addEventListener('click', () => {
  SFX.click();
  Screens.go('splash');
});
$('btn-howto-ok').addEventListener('click', () => {
  SFX.click();
  startGame();
});
$('btn-pause').addEventListener('click', () => {
  SFX.click();
  pauseGame();
});
$('btn-resume').addEventListener('click', () => {
  SFX.click();
  resumeGame();
});
$('btn-quit').addEventListener('click', () => {
  SFX.click();
  Screens.go('splash');
});
$('btn-next').addEventListener('click', () => {
  advance();
});
// ---- LAPORAN SOAL ----
$('btn-report').addEventListener('click', () => {
  SFX.click();
  openReportModal();
});
$('btn-cancel-report').addEventListener('click', () => {
  SFX.click();
  closeReportModal();
});
$('btn-submit-report').addEventListener('click', () => {
  SFX.click();
  executeSendReport();
});
$('report-overlay').addEventListener('click', (e) => {
  if (e.target === $('report-overlay')) closeReportModal();
});
$('btn-share-card').addEventListener('click', () => {
  SFX.click();
  shareCard();
});
$('btn-replay').addEventListener('click', () => {
  SFX.click();
  startGame();
});
$('btn-home').addEventListener('click', () => {
  SFX.click();
  Screens.go('splash');
});

// ---- TAB BAR: pindah layar tanpa reload (fallback href tetap jalan bila JS mati) ----
document.querySelectorAll('.tabbar-item').forEach(el => {
  el.addEventListener('click', (e) => {
    if (el.dataset.tab === 'beranda') {
      e.preventDefault();
      SFX.click();
      Screens.go('splash');
    } else if (el.dataset.tab === 'main') {
      e.preventDefault();
      SFX.click();
      if (Screens.current === 'pause') resumeGame();
      else if (Screens.current !== 'game') startGame();
    }
    // tab Kartu Poin / Profil: biarkan link jalan normal (papan.html / profil.html)
  });
});

// ---- KEYBOARD SUPPORT ----
document.addEventListener('keydown', (e) => {
  if (Screens.current === 'game') {
    if (e.key === 'Escape') pauseGame();
    if (['a','b','c','d'].includes(e.key.toLowerCase())) {
      const idx = 'abcd'.indexOf(e.key.toLowerCase());
      const btns = $('options-area').querySelectorAll('.opt-btn');
      if (btns[idx] && !btns[idx].disabled) btns[idx].click();
    }
    if (e.key === 'Enter' && !$('feedback-overlay').classList.contains('hidden')) {
      advance();
    }
  }
  if (Screens.current === 'pause' && e.key === 'Escape') resumeGame();
});

// ---- SWIPE TO CLOSE PAUSE ----
let touchStart = 0;
document.addEventListener('touchstart', e => { touchStart = e.touches[0].clientY; }, { passive: true });
document.addEventListener('touchend', e => {
  if (Screens.current === 'pause') {
    const dy = touchStart - e.changedTouches[0].clientY;
    if (dy > 60) resumeGame();
  }
}, { passive: true });

// ---- SCROLL: dibiarkan native (overscroll-behavior di tabbar.css) ----
// Listener touchmove + preventDefault yang lama DICABUT: ia memblokir
// scroll kuis di HP (bug "macet scroll") — sentuhan yang mulai di luar
// .card-stage (mis. HUD) mematikan scroll seluruh halaman kuis.

// ---- TEMA: ditangani pengaturan.js (TajwidTheme) ----
// Tema disimpan di localStorage ('tajwid-theme') dan diterapkan
// sebelum render oleh skrip awal di <head> index.html.
// pengaturan.js menyinkronkan semua tombol [data-theme].
if (window.TajwidTheme) {
  window.TajwidTheme.apply(document.documentElement.getAttribute('data-theme') || 'terang');
}
// Bunyi klik saat ganti tema (logika tema tetap di pengaturan.js).
document.addEventListener('click', e => {
  if (e.target.closest('button[data-theme]')) SFX.click();
});

// ---- INIT SPLASH ----
Screens.go('splash');
// Tab Main dari halaman lain (kartu.html) langsung masuk game: index.html?main=1
try {
  if (new URLSearchParams(location.search).has('main')) startGame();
} catch (e) {}
