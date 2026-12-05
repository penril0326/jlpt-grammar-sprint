import {
  formatTime,
  getFilteredQuestions,
  gradeExam,
  reshuffleMixedQuestions,
  startExamTimer,
  stopExamTimer,
} from "./quiz-engine.js";
import {
  getCurrentProgress,
  getLevelInfo,
  getValidLevelIds,
  isExamInProgress,
  persist,
  resetCourseSessionForCourse,
  resetQuizSessionForBank,
  state,
} from "./state.js";
import { resetLevelProgress } from "./storage.js";
import {
  configureCheatSheetForBank,
  initCheatSheetModal,
} from "./ui/cheatsheet-modal.js";
import {
  initCourseView,
  populateCourseControls,
  renderCourseView,
} from "./ui/course-view.js";
import {
  renderComingSoonView,
  renderErrorView,
  renderLevelSwitcher,
  renderLoadingView,
  renderViewModeBar,
} from "./ui/level-switcher.js";
import {
  populateFiltersForBank,
  renderQuizView,
  syncModePills,
} from "./ui/quiz-view.js";
import { initSyncModal } from "./ui/sync-modal.js";

const LEVELS_MANIFEST_URL = "./data/levels.json";

let loadRequestSeq = 0;

function applyTheme() {
  const dark = state.store.prefs.theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const btn = document.getElementById("themeBtn");
  if (btn) btn.textContent = dark ? "☀️ 淺色模式" : "🌙 深色模式";
}

function applyFurigana() {
  const on = state.store.prefs.furigana !== false;
  document.body.classList.toggle("hide-furigana", !on);
  const btn = document.getElementById("furiganaBtn");
  if (btn) {
    btn.textContent = on ? "あ 假名讀音：開" : "あ 假名讀音：關";
    btn.classList.toggle("btn-active", on);
  }
}

function updateHeaderBrand({ title, subtitle, badge }) {
  const titleEl = document.getElementById("brandTitle");
  const subEl = document.getElementById("brandSubtitle");
  const badgeEl = document.getElementById("brandBadge");

  const safeTitle = title || "JLPT 文法衝刺刷題系統";
  titleEl.textContent = safeTitle;
  document.title = badge ? `${safeTitle}（${badge}）` : safeTitle;

  if (subtitle) {
    subEl.textContent = subtitle;
    subEl.style.display = "";
  } else {
    subEl.textContent = "";
    subEl.style.display = "none";
  }

  if (badge) {
    badgeEl.textContent = badge;
    badgeEl.style.display = "";
  } else {
    badgeEl.textContent = "";
    badgeEl.style.display = "none";
  }
}

function showSection(which) {
  document.getElementById("statusView").style.display = which === "status" ? "" : "none";
  document.getElementById("quizShell").style.display = which === "quiz" ? "" : "none";
  document.getElementById("courseShell").style.display = which === "course" ? "" : "none";
}

function updateTimerDisplay(sec, visible = true) {
  const el = document.getElementById("timerDisplay");
  if (!el) return;
  if (!visible) {
    el.style.display = "none";
    return;
  }
  el.style.display = "inline-block";
  el.textContent = formatTime(sec);
}

function renderCurrentQuiz() {
  if (!state.currentBank) return;
  const progress = getCurrentProgress();
  renderQuizView({
    state,
    bank: state.currentBank,
    progress,
    callbacks: {
      onJump(idx) {
        state.curIdx = idx;
        renderCurrentQuiz();
      },
      onToggleStar(qId) {
        const prog = getCurrentProgress();
        if (prog.stars[qId]) {
          delete prog.stars[qId];
        } else {
          prog.stars[qId] = true;
        }
        persist();
        renderCurrentQuiz();
      },
      onChooseOption(optIdx) {
        chooseOption(optIdx);
      },
      onPrev() {
        if (state.curIdx > 0) {
          state.curIdx -= 1;
          renderCurrentQuiz();
        }
      },
      onNext(total) {
        if (state.curIdx < total - 1) {
          state.curIdx += 1;
          renderCurrentQuiz();
        }
      },
      onClearOne(qId) {
        const prog = getCurrentProgress();
        delete prog.answers[qId];
        persist();
        renderCurrentQuiz();
      },
    },
  });
}

function chooseOption(optIdx) {
  if (!state.currentBank || state.activeView !== "quiz") return;
  const progress = getCurrentProgress();
  const list = getFilteredQuestions(state.currentBank, progress, state);
  const q = list[state.curIdx];
  if (!q) return;
  if (optIdx < 0 || optIdx >= (q.options?.length || 0)) return;

  if (state.mode === "practice") {
    progress.answers[q.id] = optIdx;
    persist();
  } else if (!state.examSubmitted) {
    state.examAnswers[q.id] = optIdx;
  }
  renderCurrentQuiz();
}

function submitExam() {
  if (!state.currentBank) return;
  stopExamTimer(state);
  state.examSubmitted = true;
  const progress = getCurrentProgress();
  const list = getFilteredQuestions(state.currentBank, progress, state);
  state.examScore = gradeExam(list, state.examAnswers, progress);
  persist();
  renderCurrentQuiz();
}

function startExamSession() {
  if (!state.currentBank) return;
  const list = getFilteredQuestions(state.currentBank, getCurrentProgress(), state);
  startExamTimer(
    state,
    state.currentBank,
    (sec) => updateTimerDisplay(sec, true),
    () => submitExam(),
    list.length
  );
}

function syncUrlHash(levelId) {
  const desired = `#${levelId}`;
  if (window.location.hash.toLowerCase() !== desired.toLowerCase()) {
    window.location.hash = desired;
  }
}

function parseHashRoute() {
  const raw = window.location.hash.replace(/^#/, "").trim().toLowerCase();
  if (!raw) return { levelId: null, view: null };
  const [lvPart, viewPart] = raw.split("/");
  const levelId = getLevelInfo(lvPart) ? lvPart : null;
  const view = viewPart === "course" || viewPart === "quiz" ? viewPart : null;
  return { levelId, view };
}

function resolveInitialRoute() {
  const fromHash = parseHashRoute();
  if (fromHash.levelId) return fromHash;

  const last = state.store.prefs.lastLevel;
  if (last && getLevelInfo(last)) {
    return { levelId: last, view: null };
  }

  if (state.manifest?.defaultLevel && getLevelInfo(state.manifest.defaultLevel)) {
    return { levelId: state.manifest.defaultLevel, view: null };
  }

  return { levelId: state.manifest?.levels?.[0]?.id || null, view: null };
}

function renderNav() {
  const nav = document.getElementById("levelNav");
  renderLevelSwitcher(nav, state.manifest?.levels || [], state.currentLevelId, (lvId) => {
    selectLevel(lvId, { fromHash: false });
  });
}

function renderModeBar() {
  const bar = document.getElementById("viewModeBar");
  const levelInfo = getLevelInfo(state.currentLevelId);
  renderViewModeBar(bar, levelInfo, state.activeView, (nextView) => {
    selectView(nextView);
  });
}

function formatCourseHeaderBadge(course, levelInfo) {
  const parts = [];
  if (course?.lessonCount) parts.push(`${course.lessonCount} 課`);
  if (course?.grammarCount) parts.push(`${course.grammarCount} 文法`);
  if (course?.vocabCount) parts.push(`${course.vocabCount} 單字`);
  if (parts.length > 0) return parts.join("・");
  if (levelInfo?.stats?.questionCount) return `${levelInfo.stats.questionCount} 題`;
  return "";
}

async function loadAndShowQuiz(levelInfo, reqId, { forceReload = false, resetSession = true } = {}) {
  const statusView = document.getElementById("statusView");
  const levelId = levelInfo.id;
  const prevBank = state.currentBank;
  let bank = forceReload ? null : state.bankCache.get(levelId);

  if (!bank) {
    state.loadingLevel = true;
    updateHeaderBrand({
      title: levelInfo.title,
      subtitle: levelInfo.tagline,
      badge: "載入中",
    });
    renderLoadingView(statusView, levelInfo, `${levelInfo.label} 模擬題庫`);
    showSection("status");

    try {
      const resp = await fetch(levelInfo.dataUrl);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      }
      bank = await resp.json();
      if (reqId !== loadRequestSeq) return;
      state.bankCache.set(levelId, bank);
    } catch (err) {
      if (reqId !== loadRequestSeq) return;
      state.loadingLevel = false;
      state.loadError = {
        title: `無法載入 ${levelInfo.label} 題庫`,
        message: err?.message || "讀取題庫檔案失敗。",
        isFileProtocol: window.location.protocol === "file:",
      };
      renderErrorView(statusView, state.loadError, () => {
        const retryReqId = ++loadRequestSeq;
        loadAndShowQuiz(levelInfo, retryReqId, { forceReload: true, resetSession: true });
      });
      showSection("status");
      return;
    }
  }

  if (reqId !== loadRequestSeq) return;

  state.loadingLevel = false;
  state.loadError = null;
  state.currentBank = bank;

  updateHeaderBrand({
    title: bank.meta?.title || levelInfo.title,
    subtitle: bank.meta?.subtitle || levelInfo.tagline,
    badge: bank.meta?.badge || "",
  });

  if (resetSession || prevBank !== bank) {
    resetQuizSessionForBank(bank);
    populateFiltersForBank(bank, state);
    syncModePills(state.mode);
  }
  configureCheatSheetForBank(bank);

  showSection("quiz");
  renderCurrentQuiz();
}

async function loadAndShowCourse(levelInfo, reqId, { forceReload = false, resetSession = true } = {}) {
  const statusView = document.getElementById("statusView");
  const levelId = levelInfo.id;
  const prevCourse = state.currentCourse;
  let course = forceReload ? null : state.courseCache.get(levelId);

  if (!course) {
    state.loadingLevel = true;
    updateHeaderBrand({
      title: levelInfo.title,
      subtitle: levelInfo.tagline,
      badge: "載入中",
    });
    renderLoadingView(statusView, levelInfo, `${levelInfo.label} 完整教材`);
    showSection("status");

    try {
      const resp = await fetch(levelInfo.courseUrl);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      }
      course = await resp.json();
      if (reqId !== loadRequestSeq) return;
      state.courseCache.set(levelId, course);
    } catch (err) {
      if (reqId !== loadRequestSeq) return;
      state.loadingLevel = false;
      state.loadError = {
        title: `無法載入 ${levelInfo.label} 完整教材`,
        message: err?.message || "讀取教材檔案失敗。",
        isFileProtocol: window.location.protocol === "file:",
      };
      renderErrorView(statusView, state.loadError, () => {
        const retryReqId = ++loadRequestSeq;
        loadAndShowCourse(levelInfo, retryReqId, { forceReload: true, resetSession: true });
      });
      showSection("status");
      return;
    }
  }

  if (reqId !== loadRequestSeq) return;

  state.loadingLevel = false;
  state.loadError = null;
  state.currentCourse = course;

  const cachedBank = state.bankCache.get(levelId) || null;
  updateHeaderBrand({
    title: cachedBank?.meta?.title || levelInfo.title,
    subtitle: cachedBank?.meta?.subtitle || levelInfo.tagline,
    badge: formatCourseHeaderBadge(course, levelInfo),
  });
  configureCheatSheetForBank(cachedBank);

  if (resetSession || prevCourse !== course) {
    resetCourseSessionForCourse(course);
    populateCourseControls(course, state);
  }

  showSection("course");
  renderCourseView(course, state);
}

async function selectView(nextView) {
  if (nextView !== "quiz" && nextView !== "course") return;
  const levelInfo = getLevelInfo(state.currentLevelId);
  if (!levelInfo || levelInfo.status !== "ready") return;
  if (nextView === "course" && !levelInfo.courseUrl) return;

  if (nextView === state.activeView && !state.loadError && !state.loadingLevel) {
    return;
  }

  if (state.activeView === "quiz" && nextView === "course" && isExamInProgress()) {
    const ok = confirm(
      "目前正在進行計時模考且尚未交卷，切換至完整教材將結束本次模考計時（未交卷作答不會保存）。確定要切換嗎？"
    );
    if (!ok) return;
    stopExamTimer(state);
    updateTimerDisplay(0, false);
    state.mode = "practice";
    state.examSubmitted = false;
    state.examAnswers = {};
    state.examScore = null;
    syncModePills("practice");
  }

  state.activeView = nextView;
  state.loadError = null;
  state.store.prefs.lastView = nextView;
  persist();
  renderModeBar();

  const reqId = ++loadRequestSeq;
  if (nextView === "course") {
    await loadAndShowCourse(levelInfo, reqId, { resetSession: false });
  } else {
    await loadAndShowQuiz(levelInfo, reqId, { resetSession: false });
  }
}

async function selectLevel(levelId, { fromHash = false, forceReload = false, preferredView = null } = {}) {
  const levelInfo = getLevelInfo(levelId);
  if (!levelInfo) return;

  const isSameLevel = levelId === state.currentLevelId;
  if (!forceReload && isSameLevel && !state.loadError && !state.loadingLevel) {
    if (preferredView && preferredView !== state.activeView) {
      await selectView(preferredView);
    }
    return;
  }

  if (!isSameLevel && isExamInProgress()) {
    const ok = confirm(
      "目前正在進行計時模考且尚未交卷，切換級別將不會保存本次模考作答。確定要切換嗎？"
    );
    if (!ok) {
      if (fromHash && state.currentLevelId) {
        syncUrlHash(state.currentLevelId);
      }
      return;
    }
  }

  stopExamTimer(state);
  updateTimerDisplay(0, false);

  state.currentLevelId = levelId;
  state.loadError = null;
  state.store.prefs.lastLevel = levelId;
  persist();

  if (!fromHash) {
    syncUrlHash(levelId);
  }

  renderNav();

  const statusView = document.getElementById("statusView");
  const resetBtn = document.getElementById("resetBtn");

  if (levelInfo.status !== "ready" || !levelInfo.dataUrl) {
    loadRequestSeq += 1;
    state.currentBank = null;
    state.currentCourse = null;
    state.loadingLevel = false;
    state.activeView = "quiz";
    resetBtn.disabled = true;
    renderModeBar();
    configureCheatSheetForBank(null);
    updateHeaderBrand({
      title: levelInfo.title,
      subtitle: levelInfo.tagline,
      badge: "準備中",
    });

    const readyLevels = (state.manifest?.levels || []).filter((l) => l.status === "ready");
    renderComingSoonView(statusView, levelInfo, readyLevels, (targetId) => {
      selectLevel(targetId, { fromHash: false });
    });
    showSection("status");
    return;
  }

  // Decide initial view for this ready level
  const canShowCourse = Boolean(levelInfo.courseUrl);
  const desiredView = preferredView || state.store.prefs.lastView || "quiz";
  state.activeView = canShowCourse && desiredView === "course" ? "course" : "quiz";
  resetBtn.disabled = false;
  renderModeBar();

  const reqId = ++loadRequestSeq;
  if (state.activeView === "course") {
    await loadAndShowCourse(levelInfo, reqId, { forceReload, resetSession: true });
  } else {
    await loadAndShowQuiz(levelInfo, reqId, { forceReload, resetSession: true });
  }
}

function bindGlobalEvents() {
  document.getElementById("themeBtn").addEventListener("click", () => {
    state.store.prefs.theme = state.store.prefs.theme === "dark" ? "light" : "dark";
    persist();
    applyTheme();
  });

  document.getElementById("furiganaBtn").addEventListener("click", () => {
    state.store.prefs.furigana = !(state.store.prefs.furigana !== false);
    persist();
    applyFurigana();
  });

  const setSelect = document.getElementById("setSelect");
  const lessonFilter = document.getElementById("lessonFilter");
  const sectionFilter = document.getElementById("sectionFilter");
  const reshuffleBtn = document.getElementById("reshuffleBtn");

  function refreshAfterFilterChange({ forceResetExam = false } = {}) {
    state.curIdx = 0;
    reshuffleMixedQuestions(state);
    if (forceResetExam || state.mode === "exam") {
      state.examSubmitted = false;
      state.examAnswers = {};
      state.examScore = null;
    }
    if (state.mode === "exam") {
      startExamSession();
    }
    renderCurrentQuiz();
  }

  setSelect.addEventListener("change", () => {
    state.setFilter = setSelect.value;
    refreshAfterFilterChange({ forceResetExam: true });
  });

  reshuffleBtn?.addEventListener("click", () => {
    if (!state.currentBank) return;
    if (isExamInProgress() && Object.keys(state.examAnswers).length > 0) {
      const ok = confirm("目前計時模考已有作答紀錄，重新抽題／洗牌將重設計時與作答，確定要繼續嗎？");
      if (!ok) return;
    }
    refreshAfterFilterChange({ forceResetExam: true });
  });

  lessonFilter.addEventListener("change", () => {
    state.lessonFilter = lessonFilter.value;
    refreshAfterFilterChange();
  });

  sectionFilter.addEventListener("change", () => {
    state.sectionFilter = sectionFilter.value;
    refreshAfterFilterChange();
  });

  document.querySelectorAll(".pill[data-mode]").forEach((pill) => {
    pill.addEventListener("click", () => {
      if (!state.currentBank) return;
      const nextMode = pill.dataset.mode;
      state.mode = nextMode;
      syncModePills(nextMode);
      state.examSubmitted = false;
      state.examAnswers = {};
      state.examScore = null;
      state.curIdx = 0;
      if (state.mode === "exam") {
        startExamSession();
      } else {
        stopExamTimer(state);
        updateTimerDisplay(0, false);
      }
      renderCurrentQuiz();
    });
  });

  document.getElementById("submitExamBtn").addEventListener("click", submitExam);

  document.getElementById("resetBtn").addEventListener("click", () => {
    if (!state.currentLevelId) return;
    const lvInfo = getLevelInfo(state.currentLevelId);
    if (!lvInfo || lvInfo.status !== "ready") return;
    const lvLabel = lvInfo.label || state.currentLevelId.toUpperCase();
    const confirmed = confirm(
      `確定要重設 ${lvLabel} 的所有刷題與星標紀錄嗎？（其他級別與顯示設定將會保留）`
    );
    if (!confirmed) return;

    resetLevelProgress(state.store, state.currentLevelId);
    state.examAnswers = {};
    state.examSubmitted = false;
    state.examScore = null;
    if (state.activeView === "quiz" && state.currentBank) {
      renderCurrentQuiz();
    }
  });

  window.addEventListener("hashchange", () => {
    const { levelId, view } = parseHashRoute();
    if (levelId) {
      selectLevel(levelId, { fromHash: true, preferredView: view });
    }
  });

  // Keyboard shortcuts
  const cheatDlg = document.getElementById("cheatDialog");
  const syncDlg = document.getElementById("syncDialog");

  document.addEventListener("keydown", (e) => {
    if ((cheatDlg && cheatDlg.open) || (syncDlg && syncDlg.open)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const activeEl = document.activeElement;
    const tag = activeEl?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || activeEl?.isContentEditable) {
      return;
    }

    if (e.key.toLowerCase() === "f") {
      state.store.prefs.furigana = !(state.store.prefs.furigana !== false);
      persist();
      applyFurigana();
      return;
    }

    if (state.activeView !== "quiz" || !state.currentBank) return;
    const progress = getCurrentProgress();
    const list = getFilteredQuestions(state.currentBank, progress, state);
    if (!list.length) return;

    const q = list[state.curIdx];
    if (/^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < (q.options?.length || 0)) {
        chooseOption(idx);
      }
    } else if (e.key === "ArrowRight") {
      if (state.curIdx < list.length - 1) {
        state.curIdx += 1;
        renderCurrentQuiz();
      }
    } else if (e.key === "ArrowLeft") {
      if (state.curIdx > 0) {
        state.curIdx -= 1;
        renderCurrentQuiz();
      }
    } else if (e.key.toLowerCase() === "s") {
      if (progress.stars[q.id]) {
        delete progress.stars[q.id];
      } else {
        progress.stars[q.id] = true;
      }
      persist();
      renderCurrentQuiz();
    }
  });
}

async function bootstrap() {
  const statusView = document.getElementById("statusView");
  renderLoadingView(statusView, { label: "JLPT" }, "JLPT 級別清單");
  showSection("status");

  try {
    const resp = await fetch(LEVELS_MANIFEST_URL);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
    }
    state.manifest = await resp.json();
    const { levelId, view } = resolveInitialRoute();
    if (!levelId) {
      throw new Error("levels.json 未定義任何級別資料。");
    }
    await selectLevel(levelId, { fromHash: false, preferredView: view });
  } catch (err) {
    renderErrorView(
      statusView,
      {
        title: "無法載入 JLPT 級別清單",
        message: err?.message || "讀取 data/levels.json 時發生錯誤。",
        isFileProtocol: window.location.protocol === "file:",
      },
      () => bootstrap()
    );
    showSection("status");
  }
}

// App initialization
applyTheme();
applyFurigana();
initCheatSheetModal();
initCourseView({
  state,
  getCourse: () => state.currentCourse,
});
initSyncModal({
  state,
  getValidLevelIds,
  onImportApplied() {
    applyTheme();
    applyFurigana();
    if (state.activeView === "quiz" && state.currentBank) {
      renderCurrentQuiz();
    }
  },
});
bindGlobalEvents();
bootstrap();
