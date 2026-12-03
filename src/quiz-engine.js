/**
 * Pure quiz filtering, statistics, grading, and exam timer utilities.
 */

export function getFilteredQuestions(bank, progress, filters) {
  if (!bank || !Array.isArray(bank.questions)) return [];
  const answers = progress?.answers || {};
  const stars = progress?.stars || {};

  return bank.questions.filter((q) => {
    if (filters.setFilter === "wrong") {
      const picked = answers[q.id];
      if (picked === undefined || picked === q.answer) return false;
    } else if (filters.setFilter === "star") {
      if (!stars[q.id]) return false;
    } else if (filters.setFilter !== "all") {
      if (String(q.set) !== String(filters.setFilter)) return false;
    }

    if (filters.lessonFilter !== "all" && String(q.lesson) !== String(filters.lessonFilter)) {
      return false;
    }
    if (filters.sectionFilter !== "all" && q.section !== filters.sectionFilter) {
      return false;
    }
    return true;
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

export function getRecommendedSeconds(bank, setFilter) {
  const sets = bank?.sets || [];
  const sObj = sets.find((s) => String(s.set_id) === String(setFilter));
  const mins = sObj?.recommended_time_min ?? bank?.meta?.defaultExamMinutes ?? 25;
  return mins * 60;
}

export function stopExamTimer(appState) {
  if (appState.timerId !== null) {
    clearInterval(appState.timerId);
    appState.timerId = null;
  }
}

export function startExamTimer(appState, bank, onTick, onTimeUp) {
  stopExamTimer(appState);
  appState.timerSec = getRecommendedSeconds(bank, appState.setFilter);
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
