import { escapeHtml, extractSearchText, renderRuby } from "../ruby.js";

export function getCoursePosList(course, lessonId = "all") {
  const lessons = Array.isArray(course?.lessons) ? course.lessons : [];
  const targetLessons =
    lessonId === "all"
      ? lessons
      : lessons.filter((l) => String(l.lesson) === String(lessonId));

  const set = new Set();
  for (const l of targetLessons) {
    for (const v of l.vocabulary || []) {
      if (v.pos && String(v.pos).trim()) {
        set.add(String(v.pos).trim());
      }
    }
  }
  return Array.from(set);
}

function matchesKeyword(parts, kw) {
  if (!kw) return true;
  const hay = parts.join(" ").toLowerCase();
  return hay.includes(kw);
}

export function filterCourseLessons(course, { lessonId = "all", search = "", pos = "all" } = {}) {
  const lessons = Array.isArray(course?.lessons) ? course.lessons : [];
  const targetLessons =
    lessonId === "all"
      ? lessons
      : lessons.filter((l) => String(l.lesson) === String(lessonId));

  const kw = String(search || "").trim().toLowerCase();

  let totalGrammar = 0;
  let totalVocab = 0;

  const filtered = targetLessons.map((lesson) => {
    const grammar = (lesson.grammar || []).filter((g) => {
      if (!kw) return true;
      const exParts = (g.examples || []).flatMap((ex) => [
        extractSearchText(ex.jp),
        ex.zh || "",
      ]);
      return matchesKeyword(
        [
          g.id || "",
          g.pattern || "",
          extractSearchText(g.pattern_ruby),
          g.connection || "",
          g.meaning || "",
          g.explanation || "",
          g.notes || "",
          ...exParts,
        ],
        kw
      );
    });

    const vocabulary = (lesson.vocabulary || []).filter((v) => {
      if (pos !== "all" && v.pos !== pos) return false;
      if (!kw) return true;
      const exParts = (v.examples || []).flatMap((ex) => [
        extractSearchText(ex.jp),
        ex.zh || "",
      ]);
      return matchesKeyword(
        [
          v.id || "",
          v.word || "",
          v.reading || "",
          extractSearchText(v.word_ruby),
          v.pos || "",
          v.meaning || "",
          ...exParts,
        ],
        kw
      );
    });

    totalGrammar += grammar.length;
    totalVocab += vocabulary.length;

    return { lesson, grammar, vocabulary };
  });

  return { lessons: filtered, totalGrammar, totalVocab };
}

function renderExamplesList(examples) {
  if (!Array.isArray(examples) || examples.length === 0) return "";
  const items = examples
    .map(
      (ex, idx) => `
      <li class="course-ex-item">
        <span class="course-ex-num">${idx + 1}</span>
        <div class="course-ex-body">
          <div class="course-ex-jp">${renderRuby(ex.jp)}</div>
          <div class="course-ex-zh">${escapeHtml(ex.zh)}</div>
        </div>
      </li>
    `
    )
    .join("");
  return `<ul class="course-ex-list">${items}</ul>`;
}

function renderGrammarCard(g, showLessonTag) {
  const hasNotes = Boolean(g.notes && String(g.notes).trim());
  return `
    <article class="course-card grammar-card">
      <div class="course-card-head">
        <div class="course-card-title-wrap">
          <div class="course-grammar-pattern">${renderRuby(g.pattern_ruby || g.pattern)}</div>
          <div class="course-grammar-meaning">${escapeHtml(g.meaning)}</div>
        </div>
        <div class="course-card-tags">
          ${showLessonTag ? `<span class="tag">第 ${escapeHtml(g.lesson)} 課</span>` : ""}
          <span class="tag">${escapeHtml(g.id)}</span>
        </div>
      </div>
      ${
        g.connection
          ? `<div class="course-connection"><span class="course-label">接續</span><span>${renderRuby(g.connection)}</span></div>`
          : ""
      }
      ${
        g.explanation
          ? `<div class="course-explanation">${renderRuby(g.explanation)}</div>`
          : ""
      }
      ${
        hasNotes
          ? `<div class="course-note-box"><strong>💡 補充與注意：</strong>${renderRuby(g.notes)}</div>`
          : ""
      }
      ${renderExamplesList(g.examples)}
    </article>
  `;
}

function renderVocabCard(v, showLessonTag) {
  const showReadingChip = Boolean(v.reading && v.reading !== v.word);
  return `
    <article class="course-card vocab-card">
      <div class="vocab-head">
        <div class="vocab-word-line">
          <span class="vocab-word">${escapeHtml(v.word)}</span>
          ${
            showReadingChip
              ? `
            <span class="vocab-reading-wrap">
              <span class="vocab-reading">【${escapeHtml(v.reading)}】</span>
              <button type="button" class="reading-toggle-btn" title="點擊切換讀音顯示">👁 顯示讀音</button>
            </span>
          `
              : ""
          }
        </div>
        <div class="course-card-tags">
          ${v.pos ? `<span class="tag tag-pos">${escapeHtml(v.pos)}</span>` : ""}
          ${showLessonTag ? `<span class="tag">第 ${escapeHtml(v.lesson)} 課</span>` : ""}
          <span class="tag">${escapeHtml(v.id)}</span>
        </div>
      </div>
      <div class="vocab-meaning">${escapeHtml(v.meaning)}</div>
      ${renderExamplesList(v.examples)}
    </article>
  `;
}

function renderLessonBanner(lesson, grammarCount, vocabCount) {
  const objectives = Array.isArray(lesson.objectives) ? lesson.objectives : [];
  return `
    <section class="course-lesson-banner">
      <div class="course-lesson-banner-top">
        <span class="badge">第 ${escapeHtml(lesson.lesson)} 課</span>
        <span class="course-lesson-counts">文法 ${grammarCount} 條・單字 ${vocabCount} 個</span>
      </div>
      <h2 class="course-lesson-title">${renderRuby(lesson.title)}</h2>
      ${lesson.title_zh ? `<div class="course-lesson-title-zh">${escapeHtml(lesson.title_zh)}</div>` : ""}
      ${
        objectives.length > 0
          ? `<div class="course-objectives">${objectives
              .map((obj) => `<span class="course-obj-chip">🎯 ${escapeHtml(obj)}</span>`)
              .join("")}</div>`
          : ""
      }
    </section>
  `;
}

export function populateCourseControls(course, state) {
  const lessonSelect = document.getElementById("courseLessonSelect");
  const searchInput = document.getElementById("courseSearchInput");
  if (!lessonSelect || !course) return;

  const lessons = Array.isArray(course.lessons) ? course.lessons : [];
  lessonSelect.innerHTML = "";

  for (const l of lessons) {
    const opt = document.createElement("option");
    opt.value = String(l.lesson);
    const shortZh = l.title_zh ? ` — ${l.title_zh}` : "";
    opt.textContent = `第 ${l.lesson} 課${shortZh}`;
    lessonSelect.appendChild(opt);
  }

  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = `📚 全部課別（共 ${lessons.length} 課・適合全域搜尋）`;
  lessonSelect.appendChild(allOpt);

  const validLessonVals = new Set(["all", ...lessons.map((l) => String(l.lesson))]);
  if (!validLessonVals.has(String(state.courseUi.lessonId))) {
    state.courseUi.lessonId = lessons.length > 0 ? String(lessons[0].lesson) : "all";
  }
  lessonSelect.value = String(state.courseUi.lessonId);

  if (searchInput) {
    searchInput.value = state.courseUi.search || "";
  }
}

export function renderCourseView(course, state) {
  if (!course) return;

  const ui = state.courseUi;
  const lessons = Array.isArray(course.lessons) ? course.lessons : [];
  const lessonSelect = document.getElementById("courseLessonSelect");
  const posSelect = document.getElementById("coursePosFilter");
  const posField = document.getElementById("coursePosField");
  const prevBtn = document.getElementById("coursePrevLessonBtn");
  const nextBtn = document.getElementById("courseNextLessonBtn");
  const contentEl = document.getElementById("courseContent");

  if (lessonSelect) {
    lessonSelect.value = String(ui.lessonId);
  }

  // Update POS dropdown dynamically for current lesson scope
  const posList = getCoursePosList(course, ui.lessonId);
  if (posSelect) {
    if (ui.pos !== "all" && !posList.includes(ui.pos)) {
      ui.pos = "all";
    }
    posSelect.innerHTML = `<option value="all">全部詞性（${posList.length} 類）</option>`;
    for (const p of posList) {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      posSelect.appendChild(opt);
    }
    posSelect.value = ui.pos;
  }
  if (posField) {
    posField.style.display = ui.tab === "grammar" ? "none" : "";
  }

  // Update prev/next lesson buttons
  const curIdx = lessons.findIndex((l) => String(l.lesson) === String(ui.lessonId));
  if (prevBtn && nextBtn) {
    if (ui.lessonId === "all" || curIdx === -1) {
      prevBtn.disabled = true;
      nextBtn.disabled = true;
    } else {
      prevBtn.disabled = curIdx <= 0;
      nextBtn.disabled = curIdx >= lessons.length - 1;
    }
  }

  const { lessons: filteredLessons, totalGrammar, totalVocab } = filterCourseLessons(course, ui);

  // Sync tab pills & live counts
  document.querySelectorAll(".course-tab-btn[data-course-tab]").forEach((btn) => {
    const tab = btn.dataset.courseTab;
    btn.classList.toggle("active", tab === ui.tab);
    if (tab === "grammar") btn.textContent = `📘 文法詳解（${totalGrammar}）`;
    else if (tab === "vocab") btn.textContent = `📗 單字與例句（${totalVocab}）`;
    else if (tab === "all") btn.textContent = `📚 全部展開（${totalGrammar + totalVocab}）`;
  });

  // Check if any content matches for active tab
  const hasVisibleContent =
    (ui.tab === "grammar" && totalGrammar > 0) ||
    (ui.tab === "vocab" && totalVocab > 0) ||
    (ui.tab === "all" && totalGrammar + totalVocab > 0);

  if (!hasVisibleContent) {
    const canExpandSearch = ui.lessonId !== "all" && Boolean(ui.search.trim());
    contentEl.innerHTML = `
      <section class="status-card" style="margin-top:0;">
        <div class="status-icon" aria-hidden="true">🔎</div>
        <h2>找不到符合條件的教材內容</h2>
        <p class="status-tagline">請嘗試清除搜尋關鍵字、調整詞性篩選，或切換至全部課別查詢。</p>
        ${
          canExpandSearch
            ? `<div class="status-actions"><button type="button" class="btn btn-primary" id="courseSearchAllBtn">📚 改為搜尋全部課別</button></div>`
            : ""
        }
      </section>
    `;
    return;
  }

  const isAllLessons = ui.lessonId === "all";
  let html = "";

  if (!isAllLessons && filteredLessons.length === 1) {
    const { lesson, grammar, vocabulary } = filteredLessons[0];
    html += renderLessonBanner(lesson, grammar.length, vocabulary.length);

    if (ui.tab !== "vocab" && grammar.length > 0) {
      html += `
        <section class="course-section">
          <h3 class="course-section-heading">📘 文法詳解（${grammar.length}）</h3>
          <div class="course-grammar-list">
            ${grammar.map((g) => renderGrammarCard(g, false)).join("")}
          </div>
        </section>
      `;
    }

    if (ui.tab !== "grammar" && vocabulary.length > 0) {
      html += `
        <section class="course-section">
          <h3 class="course-section-heading">📗 單字與例句（${vocabulary.length}）</h3>
          <div class="course-vocab-grid">
            ${vocabulary.map((v) => renderVocabCard(v, false)).join("")}
          </div>
        </section>
      `;
    }
  } else {
    // All lessons mode: render per-lesson groups that have matching items
    for (const { lesson, grammar, vocabulary } of filteredLessons) {
      const showG = ui.tab !== "vocab" && grammar.length > 0;
      const showV = ui.tab !== "grammar" && vocabulary.length > 0;
      if (!showG && !showV) continue;

      html += `
        <section class="course-lesson-group">
          <div class="course-group-header">
            <span class="badge">第 ${escapeHtml(lesson.lesson)} 課</span>
            <strong class="course-group-title">${renderRuby(lesson.title)}</strong>
            ${lesson.title_zh ? `<span class="course-group-zh">${escapeHtml(lesson.title_zh)}</span>` : ""}
          </div>
          ${
            showG
              ? `
            <div class="course-subsection-label">📘 文法詳解（${grammar.length}）</div>
            <div class="course-grammar-list">
              ${grammar.map((g) => renderGrammarCard(g, true)).join("")}
            </div>
          `
              : ""
          }
          ${
            showV
              ? `
            <div class="course-subsection-label">📗 單字與例句（${vocabulary.length}）</div>
            <div class="course-vocab-grid">
              ${vocabulary.map((v) => renderVocabCard(v, true)).join("")}
            </div>
          `
              : ""
          }
        </section>
      `;
    }
  }

  contentEl.innerHTML = html;
}

export function initCourseView({ state, getCourse }) {
  const lessonSelect = document.getElementById("courseLessonSelect");
  const prevBtn = document.getElementById("coursePrevLessonBtn");
  const nextBtn = document.getElementById("courseNextLessonBtn");
  const searchInput = document.getElementById("courseSearchInput");
  const posSelect = document.getElementById("coursePosFilter");
  const contentEl = document.getElementById("courseContent");

  function rerender() {
    const course = getCourse();
    if (course) renderCourseView(course, state);
  }

  lessonSelect?.addEventListener("change", () => {
    state.courseUi.lessonId = lessonSelect.value;
    state.courseUi.pos = "all";
    rerender();
  });

  prevBtn?.addEventListener("click", () => {
    const course = getCourse();
    const lessons = course?.lessons || [];
    const idx = lessons.findIndex((l) => String(l.lesson) === String(state.courseUi.lessonId));
    if (idx > 0) {
      state.courseUi.lessonId = String(lessons[idx - 1].lesson);
      state.courseUi.pos = "all";
      rerender();
    }
  });

  nextBtn?.addEventListener("click", () => {
    const course = getCourse();
    const lessons = course?.lessons || [];
    const idx = lessons.findIndex((l) => String(l.lesson) === String(state.courseUi.lessonId));
    if (idx !== -1 && idx < lessons.length - 1) {
      state.courseUi.lessonId = String(lessons[idx + 1].lesson);
      state.courseUi.pos = "all";
      rerender();
    }
  });

  searchInput?.addEventListener("input", () => {
    state.courseUi.search = searchInput.value;
    rerender();
  });

  posSelect?.addEventListener("change", () => {
    state.courseUi.pos = posSelect.value;
    rerender();
  });

  document.querySelectorAll(".course-tab-btn[data-course-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.courseUi.tab = btn.dataset.courseTab;
      rerender();
    });
  });

  // Delegated handlers inside dynamic course content
  contentEl?.addEventListener("click", (e) => {
    const readingBtn = e.target.closest(".reading-toggle-btn");
    if (readingBtn) {
      const wrap = readingBtn.closest(".vocab-reading-wrap");
      if (wrap) {
        const revealed = wrap.classList.toggle("revealed");
        readingBtn.textContent = revealed ? "🙈 隱藏讀音" : "👁 顯示讀音";
      }
      return;
    }

    const searchAllBtn = e.target.closest("#courseSearchAllBtn");
    if (searchAllBtn) {
      state.courseUi.lessonId = "all";
      state.courseUi.pos = "all";
      rerender();
    }
  });
}
