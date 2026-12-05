/**
 * Pure quiz filtering, mixed-mode sampling, statistics, grading, and exam timer utilities.
 */

const MIXED_MOCK_TARGET_COUNT = 30;

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function groupIntoUnits(questions) {
  const units = [];
  const clozeGroups = new Map();

  for (const q of questions) {
    if (q.type === "cloze" && q.passage_id) {
      let group = clozeGroups.get(q.passage_id);
      if (!group) {
        group = [];
        clozeGroups.set(q.passage_id, group);
        units.push(group);
      }
      group.push(q);
    } else {
      units.push([q]);
    }
  }

  for (const group of clozeGroups.values()) {
    group.sort((a, b) => (a.num || 0) - (b.num || 0));
  }
  return units;
}

function buildMixedAllIds(questions) {
  const units = shuffleArray(groupIntoUnits(questions));
  return units.flat().map((q) => q.id);
}

function getSectionWeight(sectionId, sectionType) {
  if (sectionId === "文字・語彙") return 9;
  if (sectionId.includes("辨析") || sectionId.includes("易混淆")) return 5;
  if (sectionType === "star_order") return 4;
  return 8;
}

function allocateSectionQuotas(nonClozeBySection, sectionTypeMap, targetTotal) {
  const entries = Array.from(nonClozeBySection.entries()).map(([secId, pool]) => ({
    secId,
    cap: pool.length,
    weight: getSectionWeight(secId, sectionTypeMap.get(secId) || pool[0]?.type),
    quota: 0,
  }));
  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0 || targetTotal <= 0) return new Map();

  let assigned = 0;
  for (const e of entries) {
    const raw = Math.floor((targetTotal * e.weight) / totalWeight);
    e.quota = Math.min(e.cap, raw);
    assigned += e.quota;
  }

  // Distribute remaining slots round-robin by descending weight to sections with spare capacity
  const byPriority = [...entries].sort((a, b) => b.weight - a.weight);
  while (assigned < targetTotal) {
    let progressed = false;
    for (const e of byPriority) {
      if (assigned >= targetTotal) break;
      if (e.quota < e.cap) {
        e.quota += 1;
        assigned += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return new Map(entries.map((e) => [e.secId, e.quota]));
}

function pickLessonBalanced(pool, quota, lessonCounts) {
  const remaining = shuffleArray(pool);
  const picked = [];

  for (let k = 0; k < quota && remaining.length > 0; k++) {
    let bestIdx = 0;
    let bestCount = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const c = lessonCounts.get(remaining[i].lesson) ?? 0;
      if (c < bestCount) {
        bestCount = c;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    picked.push(chosen);
    if (chosen.lesson !== undefined && chosen.lesson !== null) {
      lessonCounts.set(chosen.lesson, (lessonCounts.get(chosen.lesson) ?? 0) + 1);
    }
  }
  return picked;
}

function buildMixedMockIds(bank, baseQuestions, targetCount = MIXED_MOCK_TARGET_COUNT) {
  if (baseQuestions.length <= targetCount) {
    return buildMixedAllIds(baseQuestions);
  }

  const clozeMap = new Map();
  const nonClozeBySection = new Map();
  let nonClozeTotal = 0;

  for (const q of baseQuestions) {
    if (q.type === "cloze" && q.passage_id) {
      let grp = clozeMap.get(q.passage_id);
      if (!grp) {
        grp = [];
        clozeMap.set(q.passage_id, grp);
      }
      grp.push(q);
    } else {
      let arr = nonClozeBySection.get(q.section);
      if (!arr) {
        arr = [];
        nonClozeBySection.set(q.section, arr);
      }
      arr.push(q);
      nonClozeTotal += 1;
    }
  }

  const clozePassages = Array.from(clozeMap.values()).map((grp) =>
    [...grp].sort((a, b) => (a.num || 0) - (b.num || 0))
  );

  // If only cloze questions exist under current filters, pick whole passages up to targetCount
  if (nonClozeTotal === 0) {
    const units = [];
    let count = 0;
    for (const p of shuffleArray(clozePassages)) {
      if (count > 0 && count + p.length > targetCount) continue;
      units.push(p);
      count += p.length;
      if (count >= targetCount) break;
    }
    if (units.length === 0 && clozePassages.length > 0) {
      units.push(clozePassages[0]);
    }
    return units.flat().map((q) => q.id);
  }

  const lessonCounts = new Map();
  for (const l of bank?.lessons || []) {
    lessonCounts.set(l.id, 0);
  }
  for (const q of baseQuestions) {
    if (q.lesson !== undefined && q.lesson !== null && !lessonCounts.has(q.lesson)) {
      lessonCounts.set(q.lesson, 0);
    }
  }

  let chosenCloze = [];
  if (clozePassages.length > 0) {
    const shuffledPassages = shuffleArray(clozePassages);
    chosenCloze = shuffledPassages[0];
    for (const q of chosenCloze) {
      if (q.lesson !== undefined && q.lesson !== null) {
        lessonCounts.set(q.lesson, (lessonCounts.get(q.lesson) ?? 0) + 1);
      }
    }
  }

  const remainingBudget = Math.max(0, Math.min(targetCount - chosenCloze.length, nonClozeTotal));
  const sectionTypeMap = new Map((bank?.sections || []).map((s) => [s.id, s.type]));
  const quotas = allocateSectionQuotas(nonClozeBySection, sectionTypeMap, remainingBudget);

  const units = [];
  for (const [secId, pool] of nonClozeBySection.entries()) {
    const quota = quotas.get(secId) || 0;
    const picked = pickLessonBalanced(pool, quota, lessonCounts);
    for (const q of picked) {
      units.push([q]);
    }
  }
  if (chosenCloze.length > 0) {
    units.push(chosenCloze);
  }

  return shuffleArray(units).flat().map((q) => q.id);
}

export function reshuffleMixedQuestions(appState) {
  if (!appState) return;
  appState.mixedSignature = null;
  appState.mixedQuestionIds = null;
}

function matchesLessonAndSection(q, filters) {
  if (filters.lessonFilter !== "all" && String(q.lesson) !== String(filters.lessonFilter)) {
    return false;
  }
  if (filters.sectionFilter !== "all" && q.section !== filters.sectionFilter) {
    return false;
  }
  return true;
}

export function getFilteredQuestions(bank, progress, filters) {
  if (!bank || !Array.isArray(bank.questions)) return [];
  const answers = progress?.answers || {};
  const stars = progress?.stars || {};

  if (filters.setFilter === "mixed_all" || filters.setFilter === "mixed_mock") {
    const base = bank.questions.filter((q) => matchesLessonAndSection(q, filters));
    if (base.length === 0) return [];

    const sig = `${bank.level || ""}|${filters.setFilter}|${filters.lessonFilter}|${filters.sectionFilter}`;
    const canCache = "mixedQuestionIds" in filters;
    let ids = canCache && filters.mixedSignature === sig ? filters.mixedQuestionIds : null;

    if (!Array.isArray(ids)) {
      ids =
        filters.setFilter === "mixed_mock"
          ? buildMixedMockIds(bank, base)
          : buildMixedAllIds(base);
      if (canCache) {
        filters.mixedSignature = sig;
        filters.mixedQuestionIds = ids;
      }
    }

    const byId = new Map(base.map((q) => [q.id, q]));
    return ids.map((id) => byId.get(id)).filter(Boolean);
  }

  return bank.questions.filter((q) => {
    if (filters.setFilter === "wrong") {
      const picked = answers[q.id];
      if (picked === undefined || picked === q.answer) return false;
    } else if (filters.setFilter === "star") {
      if (!stars[q.id]) return false;
    } else if (filters.setFilter !== "all") {
      if (String(q.set) !== String(filters.setFilter)) return false;
    }

    return matchesLessonAndSection(q, filters);
  });
}

export function computeStats(bank, progress) {
  const questions = bank?.questions || [];
  const answers = progress?.answers || {};
  const stars = progress?.stars || {};

  let done = 0;
  let ok = 0;
  let wrong = 0;
  let starCount = 0;

  for (const q of questions) {
    if (answers[q.id] !== undefined) {
      done++;
      if (answers[q.id] === q.answer) ok++;
      else wrong++;
    }
    if (stars[q.id]) {
      starCount++;
    }
  }

  return {
    total: questions.length,
    done,
    ok,
    wrong,
    starCount,
    accuracyPct: done > 0 ? Math.round((ok / done) * 100) : null,
  };
}

export function formatTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function getRecommendedSeconds(bank, setFilter, questionCount = null) {
  const sets = bank?.sets || [];
  const sObj = sets.find((s) => String(s.set_id) === String(setFilter));
  if (sObj?.recommended_time_min) {
    return sObj.recommended_time_min * 60;
  }
  if (
    (setFilter === "mixed_mock" || setFilter === "mixed_all" || setFilter === "all" || setFilter === "wrong" || setFilter === "star") &&
    Number.isFinite(questionCount) &&
    questionCount > 0
  ) {
    const mins = Math.max(5, Math.round((questionCount * 5) / 6));
    return mins * 60;
  }
  const mins = bank?.meta?.defaultExamMinutes ?? 25;
  return mins * 60;
}

export function stopExamTimer(appState) {
  if (appState.timerId !== null) {
    clearInterval(appState.timerId);
    appState.timerId = null;
  }
}

export function startExamTimer(appState, bank, onTick, onTimeUp, questionCount = null) {
  stopExamTimer(appState);
  appState.timerSec = getRecommendedSeconds(bank, appState.setFilter, questionCount);
  if (onTick) onTick(appState.timerSec);

  appState.timerId = setInterval(() => {
    if (appState.timerSec > 0) {
      appState.timerSec -= 1;
      if (onTick) onTick(appState.timerSec);
    } else {
      stopExamTimer(appState);
      if (!appState.examSubmitted && onTimeUp) {
        onTimeUp();
      }
    }
  }, 1000);
}

export function gradeExam(questions, examAnswers, progress) {
  let ok = 0;
  for (const q of questions) {
    const picked = examAnswers[q.id];
    if (picked !== undefined) {
      progress.answers[q.id] = picked;
      if (picked === q.answer) ok++;
    }
  }
  const total = questions.length;
  const pct = total > 0 ? Math.round((ok / total) * 100) : 0;
  return { ok, total, pct };
}
