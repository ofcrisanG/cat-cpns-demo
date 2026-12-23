(() => {
  'use strict';

  // Konfigurasi resmi SKD CPNS
  const PASSING_GRADES = {
    TWK: { minScore: 65, standardMax: 150, defaultCount: 30, label: 'TWK' },
    TIU: { minScore: 80, standardMax: 175, defaultCount: 35, label: 'TIU' },
    TKP: { minScore: 166, standardMax: 225, defaultCount: 45, label: 'TKP' },
  };
  const FULL_SKD_COUNT = 110;
  const FULL_SKD_MINUTES = 100;
  const SESSION_STORAGE_KEY = 'cat_cpns_app_session_v1';

  const state = {
    allQuestions: [],
    loadedBatches: [],
    setup: {
      participantName: '',
      testType: 'ALL', // 'ALL' | 'TWK' | 'TIU' | 'TKP'
      alertInputs: ['25'], // default 1 baris opsional di menit 25? Biarkan kosong atau isi contoh? User: "bisa ditambah bukan cuma 1, opsional"
    },
    exam: {
      participantName: '',
      testType: 'ALL',
      questions: [],
      answers: {}, // { [questionId]: 'A'..'E' }
      currentIndex: 0,
      durationSeconds: 0,
      remainingSeconds: 0,
      alertMinutes: [], // sorted unique positive integers (menit berjalan)
      triggeredAlerts: [], // menit yang sudah pernah dimunculkan toast-nya
      timerId: null,
      startedAt: null,
      finishedAt: null,
      navVisible: true,
    },
    resultFilter: 'ALL',
  };

  // DOM Elements
  const el = {
    viewLoading: document.getElementById('view-loading'),
    loadingSpinner: document.getElementById('loading-spinner'),
    loadingText: document.getElementById('loading-text'),
    loadingError: document.getElementById('loading-error'),
    loadingErrorMsg: document.getElementById('loading-error-msg'),

    viewSetup: document.getElementById('view-setup'),
    setupForm: document.getElementById('setup-form'),
    bankTotalPill: document.getElementById('bank-total-pill'),
    bankBreakdownFooter: document.getElementById('bank-breakdown-footer'),
    inputParticipantName: document.getElementById('input-participant-name'),
    selectTestType: document.getElementById('select-test-type'),
    rowQuestionCount: document.getElementById('row-question-count'),
    inputQuestionCount: document.getElementById('input-question-count'),
    availableCountHint: document.getElementById('available-count-hint'),
    alertRowsContainer: document.getElementById('alert-rows-container'),
    btnAddAlert: document.getElementById('btn-add-alert'),
    setupErrorBanner: document.getElementById('setup-error-banner'),
    setupDurationEstimate: document.getElementById('setup-duration-estimate'),
    btnStartExam: document.getElementById('btn-start-exam'),

    viewExam: document.getElementById('view-exam'),
    examToastContainer: document.getElementById('exam-toast-container'),
    examParticipantLabel: document.getElementById('exam-participant-label'),
    examProgressText: document.getElementById('exam-progress-text'),
    examProgressMobile: document.getElementById('exam-progress-mobile'),
    examProgressBar: document.getElementById('exam-progress-bar'),
    examTimer: document.getElementById('exam-timer'),
    btnToggleNav: document.getElementById('btn-toggle-nav'),
    btnCloseNav: document.getElementById('btn-close-nav'),
    btnFinishExam: document.getElementById('btn-finish-exam'),
    examQuestionNumber: document.getElementById('exam-question-number'),
    examQuestionMedia: document.getElementById('exam-question-media'),
    examQuestionText: document.getElementById('exam-question-text'),
    examOptionsList: document.getElementById('exam-options-list'),
    btnPrevQuestion: document.getElementById('btn-prev-question'),
    btnNextQuestion: document.getElementById('btn-next-question'),
    examNavPanel: document.getElementById('exam-nav-panel'),
    examNavGrid: document.getElementById('exam-nav-grid'),

    modalFinish: document.getElementById('modal-finish'),
    modalFinishSummary: document.getElementById('modal-finish-summary'),
    btnCancelFinish: document.getElementById('btn-cancel-finish'),
    btnConfirmFinish: document.getElementById('btn-confirm-finish'),

    viewResult: document.getElementById('view-result'),
    resultMeta: document.getElementById('result-meta'),
    resultTimeMeta: document.getElementById('result-time-meta'),
    resultOverallPill: document.getElementById('result-overall-pill'),
    resultTotalScore: document.getElementById('result-total-score'),
    resultTotalMax: document.getElementById('result-total-max'),
    resultScoreCards: document.getElementById('result-score-cards'),
    resultOverallNote: document.getElementById('result-overall-note'),
    btnOpenReview: document.getElementById('btn-open-review'),
    btnNewSession: document.getElementById('btn-new-session'),

    viewReview: document.getElementById('view-review'),
    btnBackToScore: document.getElementById('btn-back-to-score'),
    btnNewSessionReview: document.getElementById('btn-new-session-review'),
    reviewSummaryText: document.getElementById('review-summary-text'),
    resultReviewList: document.getElementById('result-review-list'),
  };

  // --- UTILITIES ---
  function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffleArray(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function calculateEstimatedMinutes(testType, questionCount) {
    if (testType === 'ALL') {
      if (questionCount >= FULL_SKD_COUNT) return FULL_SKD_MINUTES;
      return Math.max(1, Math.round((questionCount / FULL_SKD_COUNT) * FULL_SKD_MINUTES));
    }
    if (questionCount <= 0) return 1;
    return Math.max(1, Math.round((questionCount / FULL_SKD_COUNT) * FULL_SKD_MINUTES));
  }

  function getTestTypeLabel(testType) {
    if (testType === 'ALL') return 'Full SKD';
    return testType;
  }

  function showView(viewName) {
    el.viewLoading.classList.add('hidden');
    el.viewSetup.classList.add('hidden');
    el.viewExam.classList.add('hidden');
    el.viewResult.classList.add('hidden');
    el.viewReview.classList.add('hidden');

    if (viewName === 'exam') {
      document.body.classList.add('mode-exam');
    } else {
      document.body.classList.remove('mode-exam');
    }

    if (viewName === 'loading') el.viewLoading.classList.remove('hidden');
    if (viewName === 'setup') el.viewSetup.classList.remove('hidden');
    if (viewName === 'exam') el.viewExam.classList.remove('hidden');
    if (viewName === 'result') el.viewResult.classList.remove('hidden');
    if (viewName === 'review') el.viewReview.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function showSetupError(message) {
    if (!message) {
      el.setupErrorBanner.classList.add('hidden');
      el.setupErrorBanner.textContent = '';
      return;
    }
    el.setupErrorBanner.textContent = message;
    el.setupErrorBanner.classList.remove('hidden');
  }

  // --- DATA LOADING ---
  async function loadQuestionBank() {
    try {
      const indexRes = await fetch('data/index.json', { cache: 'no-store' });
      if (!indexRes.ok) {
        throw new Error(`HTTP ${indexRes.status} saat membaca data/index.json`);
      }
      const batchFiles = await indexRes.json();
      if (!Array.isArray(batchFiles) || batchFiles.length === 0) {
        throw new Error('data/index.json harus berisi array nama file JSON yang tidak kosong.');
      }

      const batchResults = await Promise.all(
        batchFiles.map(async (filename) => {
          const res = await fetch(`data/${filename}`, { cache: 'no-store' });
          if (!res.ok) {
            throw new Error(`Gagal memuat data/${filename} (HTTP ${res.status})`);
          }
          const items = await res.json();
          if (!Array.isArray(items)) {
            throw new Error(`File data/${filename} tidak berformat array JSON.`);
          }
          return { filename, items };
        })
      );

      const merged = [];
      const seenIds = new Set();
      batchResults.forEach(({ filename, items }) => {
        items.forEach((q, idx) => {
          const normalizedId = q.id || `${filename}-${idx + 1}`;
          if (!seenIds.has(normalizedId)) {
            seenIds.add(normalizedId);
            merged.push({ ...q, id: normalizedId });
          }
        });
      });

      state.allQuestions = merged;
      state.loadedBatches = batchFiles;

      renderBankSummary();
      renderAlertRows();
      updateSetupUI(true);
      if (!restoreSavedSession()) {
        showView('setup');
      }
    } catch (err) {
      el.loadingSpinner.classList.add('hidden');
      el.loadingText.classList.add('hidden');
      el.loadingError.classList.remove('hidden');
      el.loadingErrorMsg.textContent = err.message || 'Terjadi kesalahan saat membaca bank soal.';
    }
  }

  // --- SETUP VIEW ---
  function getQuestionsByType(testType) {
    if (testType === 'ALL') return state.allQuestions.slice();
    return state.allQuestions.filter((q) => q.category === testType);
  }

  function renderBankSummary() {
    const twk = state.allQuestions.filter((q) => q.category === 'TWK').length;
    const tiu = state.allQuestions.filter((q) => q.category === 'TIU').length;
    const tkp = state.allQuestions.filter((q) => q.category === 'TKP').length;

    el.bankTotalPill.textContent = `${state.allQuestions.length} Soal Siap`;
    el.bankBreakdownFooter.textContent = `Bank soal tersedia: ${state.allQuestions.length} soal (TWK ${twk} · TIU ${tiu} · TKP ${tkp}) • Batch: ${state.loadedBatches.length} file`;

    // Perbarui label opsi Full SKD sesuai total soal yang tersedia jika berbeda dari 110
    const fullOpt = el.selectTestType.querySelector('option[value="ALL"]');
    if (fullOpt) {
      const fullCount = Math.min(FULL_SKD_COUNT, state.allQuestions.length);
      const fullMin = calculateEstimatedMinutes('ALL', fullCount);
      fullOpt.textContent = `Full SKD (${fullCount} soal · ${fullMin} mnt)`;
    }
  }

  function renderAlertRows() {
    el.alertRowsContainer.innerHTML = '';

    if (state.setup.alertInputs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-cat-muted py-1.5';
      empty.textContent = 'Belum ada pengingat waktu.';
      el.alertRowsContainer.appendChild(empty);
      return;
    }

    state.setup.alertInputs.forEach((val, idx) => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-2';

      const prefix = document.createElement('span');
      prefix.className = 'text-xs text-cat-muted shrink-0';
      prefix.textContent = 'Menit ke-';

      const input = document.createElement('input');
      input.type = 'number';
      input.min = '1';
      input.max = '299';
      input.placeholder = '25';
      input.value = val;
      input.className = 'w-20 px-2.5 py-1.5 rounded-md border border-cat-border bg-white text-sm text-cat-ink focus:outline-none focus:border-cat-teal focus:ring-1 focus:ring-cat-teal';
      input.addEventListener('input', (e) => {
        state.setup.alertInputs[idx] = e.target.value;
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.title = 'Hapus pengingat';
      removeBtn.className = 'w-8 h-8 rounded-md border border-cat-border bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-cat-muted text-sm font-medium flex items-center justify-center transition-colors';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        state.setup.alertInputs.splice(idx, 1);
        renderAlertRows();
      });

      row.appendChild(prefix);
      row.appendChild(input);
      row.appendChild(removeBtn);
      el.alertRowsContainer.appendChild(row);
    });
  }

  function updateSetupUI(resetCountToDefault = false) {
    showSetupError('');
    const testType = el.selectTestType.value;
    state.setup.testType = testType;
    const pool = getQuestionsByType(testType);
    const available = pool.length;

    if (testType === 'ALL') {
      el.rowQuestionCount.classList.add('hidden');
      const count = Math.min(FULL_SKD_COUNT, available);
      const mins = calculateEstimatedMinutes('ALL', count);
      el.setupDurationEstimate.textContent = `Estimasi: ${mins} menit (${count} soal)`;
      el.btnStartExam.disabled = available === 0;
    } else {
      el.rowQuestionCount.classList.remove('hidden');
      el.availableCountHint.textContent = `Tersedia: ${available} soal`;
      el.inputQuestionCount.max = Math.max(1, available);

      if (resetCountToDefault) {
        const defCount = PASSING_GRADES[testType]?.defaultCount || 30;
        el.inputQuestionCount.value = available > 0 ? Math.min(defCount, available) : 0;
      }

      const rawCount = parseInt(el.inputQuestionCount.value, 10);
      const validCount = !isNaN(rawCount) && rawCount > 0 ? Math.min(rawCount, available) : 0;
      const mins = validCount > 0 ? calculateEstimatedMinutes(testType, validCount) : 0;
      el.setupDurationEstimate.textContent = validCount > 0
        ? `Estimasi: ${mins} menit`
        : 'Estimasi: -';
      el.btnStartExam.disabled = available === 0;
    }
  }

  // --- SESSION PERSISTENCE (ANTI-REFRESH / ANTI-CLOSE) ---
  function saveSessionState(status = 'in_progress') {
    try {
      if (!state.exam.questions || state.exam.questions.length === 0) return;
      const payload = {
        status,
        participantName: state.exam.participantName,
        testType: state.exam.testType,
        questionIds: state.exam.questions.map((q) => q.id),
        answers: state.exam.answers,
        currentIndex: state.exam.currentIndex,
        durationSeconds: state.exam.durationSeconds,
        remainingSeconds: state.exam.remainingSeconds,
        alertMinutes: state.exam.alertMinutes,
        triggeredAlerts: state.exam.triggeredAlerts,
        startedAt: state.exam.startedAt,
        finishedAt: state.exam.finishedAt,
        navVisible: state.exam.navVisible,
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Abaikan jika localStorage penuh atau diblokir browser
    }
  }

  function clearSavedSession() {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {
      // Abaikan
    }
  }

  function restoreSavedSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || !Array.isArray(saved.questionIds) || saved.questionIds.length === 0) {
        return false;
      }

      const questionMap = new Map(state.allQuestions.map((q) => [q.id, q]));
      const restoredQuestions = saved.questionIds
        .map((id) => questionMap.get(id))
        .filter(Boolean);

      if (restoredQuestions.length === 0) {
        clearSavedSession();
        return false;
      }

      const safeIndex = Math.min(
        Math.max(0, Number(saved.currentIndex) || 0),
        restoredQuestions.length - 1
      );

      state.exam = {
        participantName: saved.participantName || 'Peserta',
        testType: saved.testType || 'ALL',
        questions: restoredQuestions,
        answers: saved.answers && typeof saved.answers === 'object' ? saved.answers : {},
        currentIndex: safeIndex,
        durationSeconds: Number(saved.durationSeconds) || 60,
        remainingSeconds: Math.max(0, Number(saved.remainingSeconds) || 0),
        alertMinutes: Array.isArray(saved.alertMinutes) ? saved.alertMinutes : [],
        triggeredAlerts: Array.isArray(saved.triggeredAlerts) ? saved.triggeredAlerts : [],
        timerId: null,
        startedAt: saved.startedAt || Date.now(),
        finishedAt: saved.finishedAt || null,
        navVisible: typeof saved.navVisible === 'boolean' ? saved.navVisible : window.innerWidth >= 1024,
      };

      if (saved.status === 'finished' || state.exam.remainingSeconds <= 0) {
        state.resultFilter = 'ALL';
        renderResultView();
        showView('result');
        return true;
      }

      syncNavPanelVisibility();
      el.examToastContainer.innerHTML = '';
      showView('exam');
      renderExamView();
      startTimer();
      return true;
    } catch (_) {
      clearSavedSession();
      return false;
    }
  }

  // --- TIME NOTIFICATION TOAST ---
  function showTimeAlertToast(alertMinute) {
    const remainingText = formatTime(state.exam.remainingSeconds);
    const toast = document.createElement('div');
    toast.className = 'pointer-events-auto toast-enter bg-white border border-cat-teal/40 border-l-4 border-l-cat-teal rounded-lg shadow-md p-3.5 flex items-start justify-between gap-3';
    toast.innerHTML = `
      <div class="text-xs leading-relaxed text-cat-ink">
        <div class="font-bold text-cat-teal-dark mb-0.5">Pengingat Waktu · Menit ke-${alertMinute}</div>
        <div>Ujian sudah berjalan <strong>${alertMinute} menit</strong>. Sisa waktu: <strong class="font-mono">${remainingText}</strong>.</div>
      </div>
      <button type="button" aria-label="Tutup notifikasi" class="text-cat-muted hover:text-cat-ink text-base leading-none shrink-0">&times;</button>
    `;

    const closeBtn = toast.querySelector('button');
    const removeToast = () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    closeBtn.addEventListener('click', removeToast);

    el.examToastContainer.appendChild(toast);
    setTimeout(removeToast, 12000);
  }

  function checkTimeAlerts() {
    const elapsedSeconds = state.exam.durationSeconds - state.exam.remainingSeconds;
    if (elapsedSeconds <= 0 || state.exam.remainingSeconds <= 0) return;

    state.exam.alertMinutes.forEach((minute) => {
      if (
        !state.exam.triggeredAlerts.includes(minute) &&
        elapsedSeconds >= minute * 60
      ) {
        state.exam.triggeredAlerts.push(minute);
        showTimeAlertToast(minute);
      }
    });
  }

  // --- EXAM LOGIC ---
  function handleStartFormSubmit(e) {
    e.preventDefault();
    showSetupError('');

    const name = (el.inputParticipantName.value || '').trim();
    if (!name) {
      showSetupError('Nama Peserta wajib diisi sebelum memulai tes.');
      el.inputParticipantName.focus();
      return;
    }

    const testType = el.selectTestType.value;
    const pool = getQuestionsByType(testType);
    if (pool.length === 0) {
      showSetupError('Tidak ada soal tersedia untuk jenis tes ini.');
      return;
    }

    let count;
    if (testType === 'ALL') {
      count = Math.min(FULL_SKD_COUNT, pool.length);
    } else {
      count = parseInt(el.inputQuestionCount.value, 10);
      if (isNaN(count) || count < 1) {
        showSetupError('Jumlah soal wajib diisi minimal 1.');
        el.inputQuestionCount.focus();
        return;
      }
      if (count > pool.length) {
        showSetupError(`Jumlah soal maksimal untuk ${testType} saat ini adalah ${pool.length} soal.`);
        el.inputQuestionCount.focus();
        return;
      }
    }

    const minutes = calculateEstimatedMinutes(testType, count);

    // Kumpulkan pengingat waktu yang valid & unik (opsional)
    const alertSet = new Set();
    for (const raw of state.setup.alertInputs) {
      const trimmed = String(raw || '').trim();
      if (!trimmed) continue;
      const m = parseInt(trimmed, 10);
      if (isNaN(m) || m < 1) {
        showSetupError('Notifikasi waktu harus berupa angka menit positif (contoh: 25).');
        return;
      }
      if (m >= minutes) {
        showSetupError(`Notifikasi menit ke-${m} harus lebih kecil dari durasi tes (${minutes} menit).`);
        return;
      }
      alertSet.add(m);
    }
    const alertMinutes = Array.from(alertSet).sort((a, b) => a - b);

    const selectedQuestions = shuffleArray(pool).slice(0, count);

    state.setup.participantName = name;
    state.exam = {
      participantName: name,
      testType,
      questions: selectedQuestions,
      answers: {},
      currentIndex: 0,
      durationSeconds: minutes * 60,
      remainingSeconds: minutes * 60,
      alertMinutes,
      triggeredAlerts: [],
      timerId: null,
      startedAt: Date.now(),
      finishedAt: null,
      navVisible: window.innerWidth >= 1024,
    };

    el.examToastContainer.innerHTML = '';
    syncNavPanelVisibility();
    showView('exam');
    renderExamView();
    saveSessionState('in_progress');
    startTimer();
  }

  function startTimer() {
    stopTimer();
    updateTimerDisplay();
    state.exam.timerId = setInterval(() => {
      state.exam.remainingSeconds -= 1;
      updateTimerDisplay();
      checkTimeAlerts();
      saveSessionState('in_progress');
      if (state.exam.remainingSeconds <= 0) {
        stopTimer();
        finishExam();
      }
    }, 1000);
  }

  function stopTimer() {
    if (state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
  }

  function updateTimerDisplay() {
    el.examTimer.textContent = formatTime(state.exam.remainingSeconds);
    if (state.exam.remainingSeconds <= 300) {
      el.examTimer.classList.add('text-red-700', 'border-red-300', 'bg-red-50');
      el.examTimer.classList.remove('text-ink', 'border-paper-border', 'bg-paper-bg');
    } else {
      el.examTimer.classList.remove('text-red-700', 'border-red-300', 'bg-red-50');
      el.examTimer.classList.add('text-ink', 'border-paper-border', 'bg-paper-bg');
    }
  }

  function syncNavPanelVisibility() {
    if (state.exam.navVisible) {
      el.examNavPanel.classList.remove('hidden');
      el.btnToggleNav.textContent = 'Tutup Navigasi';
    } else {
      el.examNavPanel.classList.add('hidden');
      el.btnToggleNav.textContent = 'Navigasi Soal';
    }
  }

  function renderQuestionMedia(container, question) {
    const hasSvg = Boolean(question.image_svg && question.image_svg.trim());
    const hasImg = Boolean(question.image_url && question.image_url.trim());

    if (!hasSvg && !hasImg) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }

    container.classList.remove('hidden');
    let html = '';
    if (hasImg) {
      html += `<img src="${escapeHtml(question.image_url)}" alt="Ilustrasi soal" class="max-h-72 mx-auto object-contain rounded" />`;
    }
    if (hasSvg) {
      html += `<div class="svg-container">${question.image_svg}</div>`;
    }
    container.innerHTML = html;
  }

  function renderExamView() {
    const { participantName, questions, answers, currentIndex } = state.exam;
    const total = questions.length;
    const currentQ = questions[currentIndex];
    const answeredCount = Object.keys(answers).length;

    el.examParticipantLabel.textContent = participantName || 'Peserta';

    // Progress
    const pct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
    el.examProgressText.textContent = `Progres: ${answeredCount} / ${total} soal`;
    el.examProgressMobile.textContent = `${answeredCount} / ${total} terjawab`;
    el.examProgressBar.style.width = `${pct}%`;

    // Question number ONLY (no category / subtopic)
    el.examQuestionNumber.textContent = `SOAL NO. ${currentIndex + 1}`;
    renderQuestionMedia(el.examQuestionMedia, currentQ);
    el.examQuestionText.textContent = currentQ.question || '';

    // Options A-E
    const selectedKey = answers[currentQ.id] || null;
    el.examOptionsList.innerHTML = '';

    (currentQ.options || []).forEach((opt) => {
      const isSelected = selectedKey === opt.key;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
        isSelected
          ? 'bg-terra-soft border-terra shadow-sm'
          : 'bg-white border-paper-border hover:bg-paper-bg'
      }`;

      const badgeClass = isSelected
        ? 'bg-terra text-white border-terra'
        : 'bg-paper-bg text-ink border-paper-border';

      const svgHtml = opt.svg && opt.svg.trim()
        ? `<div class="option-svg mt-1">${opt.svg}</div>`
        : '';

      const textHtml = opt.text
        ? `<span class="text-sm sm:text-[15px] leading-relaxed text-ink">${escapeHtml(opt.text)}</span>`
        : '';

      btn.innerHTML = `
        <span class="w-8 h-8 rounded-lg border text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 ${badgeClass}">
          ${escapeHtml(opt.key)}
        </span>
        <div class="flex-1 min-w-0">
          ${textHtml}
          ${svgHtml}
        </div>
      `;

      btn.addEventListener('click', () => selectAnswer(opt.key));
      el.examOptionsList.appendChild(btn);
    });

    // Prev/Next buttons
    el.btnPrevQuestion.disabled = currentIndex === 0;
    el.btnNextQuestion.disabled = currentIndex >= total - 1;

    // Navigation Grid (2 statuses only: Belum dijawab & Sudah dijawab, + highlight soal aktif)
    el.examNavGrid.innerHTML = '';
    questions.forEach((q, idx) => {
      const isAnswered = Boolean(answers[q.id]);
      const isCurrent = idx === currentIndex;

      const numBtn = document.createElement('button');
      numBtn.type = 'button';
      numBtn.textContent = String(idx + 1);

      let classes = 'h-9 rounded-lg text-xs font-semibold border transition-colors ';
      if (isAnswered) {
        classes += 'bg-sage text-white border-sage ';
      } else {
        classes += 'bg-white text-ink border-paper-border hover:bg-paper-muted ';
      }
      if (isCurrent) {
        classes += 'ring-2 ring-terra ring-offset-1 ring-offset-paper-card ';
      }

      numBtn.className = classes;
      numBtn.addEventListener('click', () => {
        state.exam.currentIndex = idx;
        saveSessionState('in_progress');
        renderExamView();
      });
      el.examNavGrid.appendChild(numBtn);
    });
  }

  function selectAnswer(key) {
    const currentQ = state.exam.questions[state.exam.currentIndex];
    if (!currentQ) return;
    state.exam.answers[currentQ.id] = key;
    saveSessionState('in_progress');
    renderExamView();
  }

  function openFinishModal() {
    const total = state.exam.questions.length;
    const answered = Object.keys(state.exam.answers).length;
    const unanswered = total - answered;

    el.modalFinishSummary.textContent =
      unanswered > 0
        ? `Kamu sudah menjawab ${answered} dari ${total} soal (${unanswered} soal belum dijawab). Yakin ingin mengakhiri ujian sekarang?`
        : `Semua ${total} soal sudah terjawab. Yakin ingin mengakhiri ujian dan melihat hasil?`;

    el.modalFinish.classList.remove('hidden');
  }

  function closeFinishModal() {
    el.modalFinish.classList.add('hidden');
  }

  function finishExam() {
    closeFinishModal();
    stopTimer();
    el.examToastContainer.innerHTML = '';
    state.exam.finishedAt = Date.now();
    state.resultFilter = 'ALL';
    saveSessionState('finished');
    renderResultView();
    showView('result');
  }

  // --- RESULT (HALAMAN SKOR) & REVIEW ---
  function evaluateQuestion(q, userAnswer) {
    if (q.category === 'TKP') {
      const weights = q.weights || {};
      const score = userAnswer ? Number(weights[userAnswer] || 0) : 0;
      const maxWeight = Math.max(...Object.values(weights).map(Number), 5);
      return {
        score,
        maxScore: maxWeight,
        isMax: Boolean(userAnswer) && score === maxWeight,
        isCorrect: Boolean(userAnswer) && score === maxWeight,
      };
    }

    const isCorrect = Boolean(userAnswer) && userAnswer === q.answer;
    return {
      score: isCorrect ? 5 : 0,
      maxScore: 5,
      isMax: isCorrect,
      isCorrect,
    };
  }

  function renderResultView() {
    const { participantName, testType, questions, answers, durationSeconds, remainingSeconds } = state.exam;
    const usedSeconds = Math.max(0, durationSeconds - remainingSeconds);
    const totalAnswered = Object.keys(answers).length;

    el.resultMeta.textContent = `${participantName || 'Peserta'} · ${getTestTypeLabel(testType)} (${questions.length} Soal)`;
    el.resultTimeMeta.textContent = `Dijawab ${totalAnswered}/${questions.length} soal · Waktu terpakai ${formatTime(usedSeconds)}`;
    el.reviewSummaryText.textContent = `${participantName || 'Peserta'} · ${getTestTypeLabel(testType)} (${questions.length} soal)`;

    const categories = ['TWK', 'TIU', 'TKP'];
    const stats = {};
    categories.forEach((cat) => {
      stats[cat] = { count: 0, score: 0, maxScore: 0, correct: 0, answered: 0 };
    });

    let totalScore = 0;
    let totalMaxScore = 0;

    questions.forEach((q) => {
      const cat = categories.includes(q.category) ? q.category : 'TWK';
      const userAns = answers[q.id] || null;
      const res = evaluateQuestion(q, userAns);

      stats[cat].count += 1;
      stats[cat].score += res.score;
      stats[cat].maxScore += res.maxScore;
      if (userAns) stats[cat].answered += 1;
      if (res.isCorrect) stats[cat].correct += 1;

      totalScore += res.score;
      totalMaxScore += res.maxScore;
    });

    const isFullSkd =
      questions.length >= 100 &&
      stats.TWK.count > 0 &&
      stats.TIU.count > 0 &&
      stats.TKP.count > 0;

    let allPgPassed = true;
    let comparedAnyPg = false;

    el.resultScoreCards.innerHTML = '';
    categories.forEach((cat) => {
      const st = stats[cat];
      const pg = PASSING_GRADES[cat];
      const tile = document.createElement('div');
      tile.className = 'bg-cat-bg border border-cat-border rounded-lg p-4 text-center';

      if (st.count === 0) {
        tile.innerHTML = `
          <div class="text-xs font-bold uppercase tracking-wider text-cat-muted">${cat}</div>
          <div class="text-xl font-bold text-slate-400 my-1">-</div>
          <div class="text-[11px] text-cat-muted">Tidak diujikan</div>
        `;
        el.resultScoreCards.appendChild(tile);
        return;
      }

      const pct = st.maxScore > 0 ? Math.round((st.score / st.maxScore) * 100) : 0;
      const canComparePg = st.maxScore >= pg.minScore && (isFullSkd || st.maxScore === pg.standardMax);
      const passedPg = st.score >= pg.minScore;
      if (canComparePg) {
        comparedAnyPg = true;
        if (!passedPg) allPgPassed = false;
      }

      const subText = canComparePg
        ? `PG ${pg.minScore} · ${passedPg ? 'Lulus' : 'Belum'}`
        : `${pct}% · ${cat === 'TKP' ? `Dijawab ${st.answered}/${st.count}` : `Benar ${st.correct}/${st.count}`}`;

      tile.innerHTML = `
        <div class="text-xs font-bold uppercase tracking-wider text-cat-ink">${cat}</div>
        <div class="text-xl font-extrabold text-cat-ink my-1 tabular-nums">${st.score} <span class="text-xs font-medium text-cat-muted">/ ${st.maxScore}</span></div>
        <div class="text-[11px] font-medium ${canComparePg ? (passedPg ? 'text-emerald-700' : 'text-red-600') : 'text-cat-muted'}">${subText}</div>
      `;
      el.resultScoreCards.appendChild(tile);
    });

    const totalPct = totalMaxScore > 0 ? Math.round((totalScore / totalMaxScore) * 100) : 0;
    el.resultTotalScore.textContent = String(totalScore);
    el.resultTotalMax.textContent = `/ ${totalMaxScore}`;

    if (comparedAnyPg) {
      if (allPgPassed) {
        el.resultOverallPill.className = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-emerald-100 text-emerald-800';
        el.resultOverallPill.textContent = 'LULUS PG';
        el.resultOverallNote.textContent = `Selamat! Semua kategori yang diujikan memenuhi Passing Grade (${totalPct}%).`;
      } else {
        el.resultOverallPill.className = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-red-100 text-red-700';
        el.resultOverallPill.textContent = 'BELUM PG';
        el.resultOverallNote.textContent = `Skor masih di bawah Passing Grade pada salah satu kategori (${totalPct}%). Cek pembahasan untuk evaluasi.`;
      }
    } else {
      el.resultOverallPill.className = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-cat-teal-soft text-cat-teal-dark';
      el.resultOverallPill.textContent = `${totalPct}% SKOR`;
      el.resultOverallNote.textContent = 'Mode latihan parsial. Ambang batas SKD penuh: TWK 65 · TIU 80 · TKP 166.';
    }

    renderReviewList();
  }

  function styleResultFilterButtons() {
    document.querySelectorAll('.rfilter-btn').forEach((btn) => {
      const active = btn.dataset.rfilter === state.resultFilter;
      btn.className = `rfilter-btn px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
        active
          ? 'bg-cat-teal text-white border-cat-teal'
          : 'bg-white text-cat-ink border-cat-border hover:bg-cat-bg'
      }`;
    });
  }

  function renderReviewList() {
    styleResultFilterButtons();
    const { questions, answers } = state.exam;

    const filteredItems = questions
      .map((q, idx) => ({ q, idx, userAns: answers[q.id] || null }))
      .filter(({ q, userAns }) => {
        if (state.resultFilter === 'UNANSWERED') return !userAns;
        if (state.resultFilter === 'INCORRECT') {
          const ev = evaluateQuestion(q, userAns);
          return !ev.isMax;
        }
        return true;
      });

    el.resultReviewList.innerHTML = '';
    if (filteredItems.length === 0) {
      el.resultReviewList.innerHTML = `
        <div class="bg-white border border-cat-border rounded-lg p-6 text-center text-sm text-cat-muted">
          Tidak ada soal pada filter pembahasan ini.
        </div>
      `;
      return;
    }

    filteredItems.forEach(({ q, idx, userAns }) => {
      const ev = evaluateQuestion(q, userAns);
      const card = document.createElement('article');
      card.className = 'bg-white border border-cat-border rounded-lg p-5 sm:p-6 shadow-sm space-y-4';

      let statusPill = '';
      if (!userAns) {
        statusPill = '<span class="text-xs font-medium px-2.5 py-0.5 rounded bg-slate-100 text-cat-muted">Tidak Dijawab (0 poin)</span>';
      } else if (q.category === 'TKP') {
        statusPill = `<span class="text-xs font-medium px-2.5 py-0.5 rounded ${
          ev.isMax ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
        }">Poin TKP: ${ev.score} / ${ev.maxScore}</span>`;
      } else if (ev.isCorrect) {
        statusPill = '<span class="text-xs font-medium px-2.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Benar (+5)</span>';
      } else {
        statusPill = '<span class="text-xs font-medium px-2.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">Salah (0)</span>';
      }

      const typeLabel = q.type === 'generated_hots' ? 'HOTS' : q.type === 'referensi_fr' ? 'FR' : (q.type || '');

      let mediaHtml = '';
      if (q.image_url && q.image_url.trim()) {
        mediaHtml += `<img src="${escapeHtml(q.image_url)}" alt="Ilustrasi soal" class="max-h-64 mx-auto object-contain rounded" />`;
      }
      if (q.image_svg && q.image_svg.trim()) {
        mediaHtml += `<div class="svg-container">${q.image_svg}</div>`;
      }

      const optionsHtml = (q.options || [])
        .map((opt) => {
          const isUser = userAns === opt.key;
          const isKey = q.category !== 'TKP' && q.answer === opt.key;
          const tkpWeight = q.category === 'TKP' && q.weights ? q.weights[opt.key] : null;
          const isBestTkp = q.category === 'TKP' && tkpWeight === ev.maxScore;

          let rowClass = 'border-slate-200 bg-white';
          if (isKey || isBestTkp) {
            rowClass = 'border-emerald-500 bg-emerald-50/70';
          } else if (isUser && !isKey) {
            rowClass = 'border-red-400 bg-red-50/60';
          }

          const tags = [];
          if (isUser) tags.push('<span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-cat-ink text-white">Jawabanmu</span>');
          if (isKey) tags.push('<span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-600 text-white">Kunci</span>');
          if (tkpWeight !== null && tkpWeight !== undefined) {
            tags.push(`<span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-cat-ink">Bobot: ${tkpWeight}</span>`);
          }

          return `
            <div class="p-3 rounded-lg border ${rowClass} flex items-start gap-3">
              <span class="w-6 h-6 rounded border border-slate-200 bg-slate-50 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                ${escapeHtml(opt.key)}
              </span>
              <div class="flex-1 min-w-0">
                ${opt.text ? `<div class="text-sm text-cat-ink leading-relaxed">${escapeHtml(opt.text)}</div>` : ''}
                ${opt.svg ? `<div class="option-svg mt-1">${opt.svg}</div>` : ''}
                ${tags.length > 0 ? `<div class="flex flex-wrap gap-1.5 mt-1.5">${tags.join('')}</div>` : ''}
              </div>
            </div>
          `;
        })
        .join('');

      card.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-cat-ink">Soal #${idx + 1}</span>
            <span class="text-xs font-semibold px-2 py-0.5 rounded bg-cat-teal-soft text-cat-teal-dark">${escapeHtml(q.category)}</span>
            ${q.subtopic ? `<span class="text-xs text-cat-muted">${escapeHtml(q.subtopic)}</span>` : ''}
            ${typeLabel ? `<span class="text-[11px] px-2 py-0.5 rounded border border-cat-border text-cat-muted">${escapeHtml(typeLabel)}</span>` : ''}
          </div>
          ${statusPill}
        </div>

        ${mediaHtml ? `<div class="p-3 bg-slate-50 border border-slate-200 rounded-lg">${mediaHtml}</div>` : ''}

        <div class="text-[15px] leading-relaxed text-cat-ink whitespace-pre-line">${escapeHtml(q.question || '')}</div>

        <div class="space-y-2">${optionsHtml}</div>

        ${
          q.explanation
            ? `<div class="rounded-lg bg-cat-bg border border-cat-border p-4">
                <div class="text-xs font-bold uppercase tracking-wider text-cat-teal-dark mb-1">Pembahasan</div>
                <p class="text-sm text-cat-ink leading-relaxed whitespace-pre-line">${escapeHtml(q.explanation)}</p>
              </div>`
            : ''
        }
      `;

      el.resultReviewList.appendChild(card);
    });
  }

  function resetAndReturnToSetup() {
    stopTimer();
    clearSavedSession();
    el.examToastContainer.innerHTML = '';
    el.inputParticipantName.value = state.setup.participantName || '';
    updateSetupUI(false);
    showView('setup');
  }

  // --- EVENT LISTENERS ---
  function bindEvents() {
    el.setupForm.addEventListener('submit', handleStartFormSubmit);

    el.selectTestType.addEventListener('change', () => {
      updateSetupUI(true);
    });

    el.inputQuestionCount.addEventListener('input', () => {
      updateSetupUI(false);
    });

    el.btnAddAlert.addEventListener('click', () => {
      state.setup.alertInputs.push('');
      renderAlertRows();
      const inputs = el.alertRowsContainer.querySelectorAll('input');
      if (inputs.length > 0) inputs[inputs.length - 1].focus();
    });

    el.btnPrevQuestion.addEventListener('click', () => {
      if (state.exam.currentIndex > 0) {
        state.exam.currentIndex -= 1;
        saveSessionState('in_progress');
        renderExamView();
      }
    });

    el.btnNextQuestion.addEventListener('click', () => {
      if (state.exam.currentIndex < state.exam.questions.length - 1) {
        state.exam.currentIndex += 1;
        saveSessionState('in_progress');
        renderExamView();
      }
    });

    el.btnToggleNav.addEventListener('click', () => {
      state.exam.navVisible = !state.exam.navVisible;
      saveSessionState('in_progress');
      syncNavPanelVisibility();
    });

    el.btnCloseNav.addEventListener('click', () => {
      state.exam.navVisible = false;
      saveSessionState('in_progress');
      syncNavPanelVisibility();
    });

    el.btnFinishExam.addEventListener('click', openFinishModal);
    el.btnCancelFinish.addEventListener('click', closeFinishModal);
    el.btnConfirmFinish.addEventListener('click', finishExam);

    el.btnOpenReview.addEventListener('click', () => {
      renderReviewList();
      showView('review');
    });

    el.btnBackToScore.addEventListener('click', () => {
      showView('result');
    });

    el.btnNewSession.addEventListener('click', resetAndReturnToSetup);
    el.btnNewSessionReview.addEventListener('click', resetAndReturnToSetup);

    document.querySelectorAll('.rfilter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.resultFilter = btn.dataset.rfilter;
        renderReviewList();
      });
    });

    // Keyboard shortcuts during exam
    document.addEventListener('keydown', (e) => {
      if (el.viewExam.classList.contains('hidden')) return;
      if (!el.modalFinish.classList.contains('hidden')) {
        if (e.key === 'Escape') closeFinishModal();
        return;
      }
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const upper = e.key.toUpperCase();
      if (['A', 'B', 'C', 'D', 'E'].includes(upper)) {
        const currentQ = state.exam.questions[state.exam.currentIndex];
        if (currentQ && currentQ.options && currentQ.options.some((o) => o.key === upper)) {
          selectAnswer(upper);
        }
      } else if (e.key === 'ArrowLeft') {
        if (state.exam.currentIndex > 0) {
          state.exam.currentIndex -= 1;
          saveSessionState('in_progress');
          renderExamView();
        }
      } else if (e.key === 'ArrowRight') {
        if (state.exam.currentIndex < state.exam.questions.length - 1) {
          state.exam.currentIndex += 1;
          saveSessionState('in_progress');
          renderExamView();
        }
      }
    });
  }

  // Init
  bindEvents();
  loadQuestionBank();
})();
