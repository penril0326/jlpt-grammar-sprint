/**
 * Pure v2 localStorage persistence and cross-device sync codec.
 * Storage key: jlpt_grammar_sprint_v2
 * Progress code prefix: JLPT2:
 */

export const STORAGE_KEY = "jlpt_grammar_sprint_v2";
export const CODE_PREFIX = "JLPT2:";
export const DEFAULT_VALID_LEVEL_IDS = new Set(["n1", "n2", "n3", "n4", "n5"]);

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

export function createEmptyStore() {
  return {
    version: 2,
    prefs: {
      theme: "light",
      furigana: true,
      lastLevel: null,
      lastView: "quiz",
    },
    levels: {},
  };
}

function normalizeLevelEntry(raw) {
  const answers = {};
  const stars = {};
  if (isPlainObject(raw)) {
    if (isPlainObject(raw.answers)) {
      for (const [k, v] of Object.entries(raw.answers)) {
        if (k && Number.isInteger(v) && v >= 0 && v <= 7) {
          answers[k] = v;
        }
      }
    }
    if (isPlainObject(raw.stars)) {
      for (const [k, v] of Object.entries(raw.stars)) {
        if (k && v === true) {
          stars[k] = true;
        }
      }
    }
  }
  return { answers, stars };
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed) || parsed.version !== 2) {
      return createEmptyStore();
    }
    const prefsRaw = isPlainObject(parsed.prefs) ? parsed.prefs : {};
    const levelsRaw = isPlainObject(parsed.levels) ? parsed.levels : {};
    const levels = {};
    for (const [lvId, entry] of Object.entries(levelsRaw)) {
      if (typeof lvId === "string" && lvId) {
        levels[lvId] = normalizeLevelEntry(entry);
      }
    }
    return {
      version: 2,
      prefs: {
        theme: prefsRaw.theme === "dark" ? "dark" : "light",
        furigana: prefsRaw.furigana !== false,
        lastLevel: typeof prefsRaw.lastLevel === "string" && prefsRaw.lastLevel ? prefsRaw.lastLevel : null,
        lastView: prefsRaw.lastView === "course" ? "course" : "quiz",
      },
      levels,
    };
  } catch {
    return createEmptyStore();
  }
}

export function saveStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota/storage errors in restricted browser environments.
  }
}

export function ensureLevelProgress(store, levelId) {
  if (!store.levels || !isPlainObject(store.levels)) {
    store.levels = {};
  }
  if (!store.levels[levelId]) {
    store.levels[levelId] = { answers: {}, stars: {} };
  }
  return store.levels[levelId];
}

export function resetLevelProgress(store, levelId) {
  if (!levelId) return;
  if (!store.levels || !isPlainObject(store.levels)) {
    store.levels = {};
  }
  store.levels[levelId] = { answers: {}, stars: {} };
  saveStore(store);
}

export function encodeProgressCode(store) {
  const compactLevels = {};
  for (const [lvId, entry] of Object.entries(store.levels || {})) {
    if (!isPlainObject(entry)) continue;
    const a = isPlainObject(entry.answers) ? entry.answers : {};
    const s = {};
    if (isPlainObject(entry.stars)) {
      for (const [qId, val] of Object.entries(entry.stars)) {
        if (val === true) s[qId] = true;
      }
    }
    if (Object.keys(a).length > 0 || Object.keys(s).length > 0) {
      compactLevels[lvId] = { a, s };
    }
  }

  const payload = {
    v: 2,
    p: {
      th: store.prefs?.theme === "dark" ? "dark" : "light",
      f: store.prefs?.furigana !== false,
      lv: store.prefs?.lastLevel || null,
      vw: store.prefs?.lastView === "course" ? "course" : "quiz",
    },
    l: compactLevels,
  };

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return CODE_PREFIX + btoa(bin);
}

export function buildExportJson(store) {
  const cleanLevels = {};
  for (const [lvId, entry] of Object.entries(store.levels || {})) {
    if (!isPlainObject(entry)) continue;
    cleanLevels[lvId] = normalizeLevelEntry(entry);
  }
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      prefs: {
        theme: store.prefs?.theme === "dark" ? "dark" : "light",
        furigana: store.prefs?.furigana !== false,
        lastLevel: store.prefs?.lastLevel || null,
        lastView: store.prefs?.lastView === "course" ? "course" : "quiz",
      },
      levels: cleanLevels,
    },
    null,
    2
  );
}

function getCachedBank(bankCache, levelId) {
  if (!bankCache) return null;
  if (bankCache instanceof Map) return bankCache.get(levelId) || null;
  return bankCache[levelId] || null;
}

function sanitizeLevelWithBank(rawAnswers, rawStars, bank) {
  const optionCountById = new Map();
  for (const q of bank.questions || []) {
    optionCountById.set(q.id, Array.isArray(q.options) ? q.options.length : 0);
  }

  const cleanAnswers = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const optCount = optionCountById.get(qId);
    if (optCount !== undefined && Number.isInteger(val) && val >= 0 && val < optCount) {
      cleanAnswers[qId] = val;
    }
  }

  const cleanStars = {};
  for (const [qId, val] of Object.entries(rawStars)) {
    if (optionCountById.has(qId) && val === true) {
      cleanStars[qId] = true;
    }
  }

  return { answers: cleanAnswers, stars: cleanStars };
}

function sanitizeUnloadedLevel(rawAnswers, rawStars) {
  const cleanAnswers = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    if (typeof qId === "string" && qId.length > 0 && Number.isInteger(val) && val >= 0 && val <= 7) {
      cleanAnswers[qId] = val;
    }
  }

  const cleanStars = {};
  for (const [qId, val] of Object.entries(rawStars)) {
    if (typeof qId === "string" && qId.length > 0 && typeof val === "boolean" && val) {
      cleanStars[qId] = true;
    }
  }

  return { answers: cleanAnswers, stars: cleanStars };
}

export function decodeProgressPayload(rawText, { bankCache = null, validLevelIds = DEFAULT_VALID_LEVEL_IDS } = {}) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    throw new Error("請先貼上進度碼或選擇 JSON 檔案。");
  }

  let jsonStr = trimmed;
  if (trimmed.startsWith(CODE_PREFIX)) {
    try {
      const bin = atob(trimmed.slice(CODE_PREFIX.length).trim());
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      jsonStr = new TextDecoder().decode(bytes);
    } catch {
      throw new Error("進度碼解碼失敗，請確認已完整複製 JLPT2: 開頭的字串。");
    }
  }

  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    throw new Error("格式錯誤：無法解析進度碼或 JSON 內容（僅支援 JLPT2: 或 v2 JSON）。");
  }

  if (!isPlainObject(data)) {
    throw new Error("進度資料格式不正確。");
  }

  const ver = data.v ?? data.version;
  if (ver !== 2) {
    throw new Error("不支援的進度資料版本（僅支援 v2 格式與 JLPT2: 進度碼）。");
  }

  const rawPrefs = data.p ?? data.prefs ?? {};
  if (!isPlainObject(rawPrefs)) {
    throw new Error("進度偏好設定格式不正確。");
  }

  const rawLevels = data.l ?? data.levels;
  if (!isPlainObject(rawLevels)) {
    throw new Error("進度級別資料格式不正確。");
  }

  const allowedLevels = validLevelIds instanceof Set && validLevelIds.size > 0
    ? validLevelIds
    : DEFAULT_VALID_LEVEL_IDS;

  const rawTheme = rawPrefs.th ?? rawPrefs.theme;
  const rawFurigana = rawPrefs.f !== undefined ? rawPrefs.f : rawPrefs.furigana;
  const rawLastLevel = rawPrefs.lv !== undefined ? rawPrefs.lv : rawPrefs.lastLevel;
  const rawLastView = rawPrefs.vw !== undefined ? rawPrefs.vw : rawPrefs.lastView;

  const prefs = {
    theme: rawTheme === "dark" ? "dark" : "light",
    furigana: rawFurigana !== undefined ? Boolean(rawFurigana) : true,
    lastLevel: typeof rawLastLevel === "string" && allowedLevels.has(rawLastLevel) ? rawLastLevel : null,
    lastView: rawLastView === "course" ? "course" : "quiz",
  };

  const cleanLevels = {};
  let totalAnswers = 0;
  let totalStars = 0;

  for (const [levelId, entry] of Object.entries(rawLevels)) {
    if (!allowedLevels.has(levelId)) continue;
    if (!isPlainObject(entry)) {
      throw new Error(`級別 ${levelId} 的進度結構不正確。`);
    }

    const rawAnswers = entry.a !== undefined ? entry.a : entry.answers;
    const rawStars = entry.s !== undefined ? entry.s : entry.stars;

    const answersObj = rawAnswers === undefined ? {} : rawAnswers;
    const starsObj = rawStars === undefined ? {} : rawStars;

    if (!isPlainObject(answersObj) || !isPlainObject(starsObj)) {
      throw new Error(`級別 ${levelId} 的作答或星標資料格式不正確。`);
    }

    const bank = getCachedBank(bankCache, levelId);
    const cleaned = bank
      ? sanitizeLevelWithBank(answersObj, starsObj, bank)
      : sanitizeUnloadedLevel(answersObj, starsObj);

    cleanLevels[levelId] = cleaned;
    totalAnswers += Object.keys(cleaned.answers).length;
    totalStars += Object.keys(cleaned.stars).length;
  }

  return {
    prefs,
    levels: cleanLevels,
    stats: {
      levelCount: Object.keys(cleanLevels).length,
      answerCount: totalAnswers,
      starCount: totalStars,
    },
  };
}

export function mergeImportedProgress(store, parsed, mode = "merge") {
  if (mode === "replace") {
    store.levels = {};
    for (const [lvId, data] of Object.entries(parsed.levels)) {
      store.levels[lvId] = {
        answers: { ...data.answers },
        stars: { ...data.stars },
      };
    }
    store.prefs.theme = parsed.prefs.theme;
    store.prefs.furigana = parsed.prefs.furigana;
    if (parsed.prefs.lastLevel) {
      store.prefs.lastLevel = parsed.prefs.lastLevel;
    }
  } else {
    for (const [lvId, data] of Object.entries(parsed.levels)) {
      const cur = ensureLevelProgress(store, lvId);
      cur.answers = { ...cur.answers, ...data.answers };
      cur.stars = { ...cur.stars, ...data.stars };
    }
  }
  saveStore(store);
}
