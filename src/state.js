import {
  DEFAULT_VALID_LEVEL_IDS,
  ensureLevelProgress,
  loadStore,
  saveStore,
} from "./storage.js";

export const state = {
  manifest: null,
  currentLevelId: null,
  activeView: "quiz", // "quiz" | "course"
  currentBank: null,
  currentCourse: null,
  bankCache: new Map(),
  courseCache: new Map(),
  loadingLevel: false,
  loadError: null,

  mode: "practice",
  setFilter: "all",
  lessonFilter: "all",
  sectionFilter: "all",
  curIdx: 0,
  mixedSignature: null,
  mixedQuestionIds: null,

  examSubmitted: false,
  examAnswers: {},
  examScore: null,
  timerSec: 25 * 60,
  timerId: null,

  courseUi: {
    lessonId: "1", // lesson number string or "all"
    tab: "all", // "grammar" | "vocab" | "all"
    search: "",
    pos: "all",
  },

  store: loadStore(),
};

export function persist() {
  saveStore(state.store);
}

export function getLevelInfo(levelId) {
  if (!state.manifest || !Array.isArray(state.manifest.levels)) return null;
  return state.manifest.levels.find((lv) => lv.id === levelId) || null;
}

export function getValidLevelIds() {
  if (!state.manifest || !Array.isArray(state.manifest.levels)) {
    return DEFAULT_VALID_LEVEL_IDS;
  }
  return new Set(state.manifest.levels.map((lv) => lv.id));
}

export function getCurrentProgress() {
  if (!state.currentLevelId) {
    return { answers: {}, stars: {} };
  }
  return ensureLevelProgress(state.store, state.currentLevelId);
}

export function isExamInProgress() {
  return (
    state.activeView === "quiz" &&
    state.mode === "exam" &&
    !state.examSubmitted &&
    state.currentBank !== null
  );
}

export function resetQuizSessionForBank(bank) {
  const firstSetId = Array.isArray(bank.sets) && bank.sets.length > 0
    ? String(bank.sets[0].set_id)
    : "all";
  state.mode = "practice";
  state.setFilter = firstSetId;
  state.lessonFilter = "all";
  state.sectionFilter = "all";
  state.curIdx = 0;
  state.mixedSignature = null;
  state.mixedQuestionIds = null;
  state.examSubmitted = false;
  state.examAnswers = {};
  state.examScore = null;
  state.timerSec = (bank.meta?.defaultExamMinutes || 25) * 60;
}

export function resetCourseSessionForCourse(course) {
  const firstLesson = Array.isArray(course?.lessons) && course.lessons.length > 0
    ? String(course.lessons[0].lesson)
    : "all";
  state.courseUi = {
    lessonId: firstLesson,
    tab: "all",
    search: "",
    pos: "all",
  };
}
