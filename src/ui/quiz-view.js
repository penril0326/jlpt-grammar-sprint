import { computeStats, getFilteredQuestions } from "../quiz-engine.js";
import { escapeHtml, highlightPassage, renderRuby } from "../ruby.js";

function getLessonLabel(bank, lessonId) {
  if (lessonId === undefined || lessonId === null) return "";
  const lessons = bank?.lessons || [];
  const found = lessons.find((l) => String(l.id) === String(lessonId));
  if (found) return found.label;
  return `第 ${lessonId} 課`;
}

export function populateFiltersForBank(bank, appState) {
  const setSelect = document.getElementById("setSelect");
  const lessonFilter = document.getElementById("lessonFilter");
  const lessonField = document.getElementById("lessonFilterField");
  const sectionFilter = document.getElementById("sectionFilter");
  const sectionField = document.getElementById("sectionFilterField");

  // Sets dropdown
  setSelect.innerHTML = "";
  const totalCount = (bank.questions || []).length;
  const setOpts = [
    ...(bank.sets || []).map((s) => ({ v: String(s.set_id), t: s.title })),
    { v: "mixed_mock", t: "🎯 隨機混合模擬卷（全課・全題型 30 題）" },
    { v: "mixed_all", t: `🎲 全部 ${totalCount} 題（全課・全題型混合打亂）` },
    { v: "all", t: `🔥 全部 ${totalCount} 題（依序全刷）` },
    { v: "wrong", t: "❌ 錯題本專攻（只練曾答錯題）" },
    { v: "star", t: "⭐ 星標重點題重練" },
  ];
  for (const o of setOpts) {
    const opt = document.createElement("option");
    opt.value = o.v;
    opt.textContent = o.t;
    setSelect.appendChild(opt);
  }
  setSelect.value = appState.setFilter;

  // Lessons dropdown (hide if bank.lessons is empty)
  const lessons = Array.isArray(bank.lessons) ? bank.lessons : [];
  lessonFilter.innerHTML = "";
  if (lessons.length > 0) {
    lessonField.style.display = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = `全部課別（共 ${lessons.length} 課）`;
    lessonFilter.appendChild(allOpt);
    for (const l of lessons) {
      const opt = document.createElement("option");
      opt.value = String(l.id);
      opt.textContent = l.label;
      lessonFilter.appendChild(opt);
    }
    lessonFilter.value = appState.lessonFilter;
  } else {
    lessonField.style.display = "none";
    appState.lessonFilter = "all";
  }

  // Sections dropdown (hide if bank.sections is empty)
  const sections = Array.isArray(bank.sections) ? bank.sections : [];
  sectionFilter.innerHTML = "";
  if (sections.length > 0) {
    sectionField.style.display = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "全部題型";
    sectionFilter.appendChild(allOpt);
    for (const sec of sections) {
      const opt = document.createElement("option");
      opt.value = sec.id;
      opt.textContent = sec.label;
      sectionFilter.appendChild(opt);
    }
    sectionFilter.value = appState.sectionFilter;
  } else {
    sectionField.style.display = "none";
    appState.sectionFilter = "all";
  }
}

export function syncModePills(mode) {
  document.querySelectorAll(".pill[data-mode]").forEach((pill) => {
    pill.classList.toggle("active", pill.dataset.mode === mode);
  });
}

export function renderStats(bank, progress) {
  const stats = computeStats(bank, progress);
  document.getElementById("statDone").textContent = `${stats.done} / ${stats.total}`;
  document.getElementById("statAcc").textContent =
    stats.accuracyPct !== null ? `${stats.accuracyPct}% (${stats.ok}/${stats.done})` : "-";
  document.getElementById("statWrong").textContent = String(stats.wrong);
  document.getElementById("statStar").textContent = String(stats.starCount);
}

function renderStarOrderBreakdown(q) {
  if (!Array.isArray(q.full_order) || q.full_order.length === 0) return "";
  const chips = q.full_order
    .map((optIdx, pos) => {
      const isStarPos = optIdx === q.answer;
      const optText = q.options?.[optIdx] ?? "";
      const prefix = isStarPos ? `★ ${optIdx + 1}.` : `${optIdx + 1}.`;
      const chip = `<span class="star-chip${isStarPos ? " is-star" : ""}"><span>${prefix}</span><span>${renderRuby(optText)}</span></span>`;
      const arrow = pos < q.full_order.length - 1 ? `<span class="star-arrow">→</span>` : "";
      return chip + arrow;
    })
    .join("");

  return `
    <div class="star-order-box">
      <div class="star-order-title">【★ 排序解析】</div>
      <div class="star-order-chips">${chips}</div>
    </div>
  `;
}

export function renderQuizView({ state, bank, progress, callbacks }) {
  if (!bank) return;

  renderStats(bank, progress);
  const list = getFilteredQuestions(bank, progress, state);

  const area = document.getElementById("questionArea");
  const grid = document.getElementById("qGrid");
  const submitWrap = document.getElementById("examSubmitWrap");
  const scoreBox = document.getElementById("examScoreBox");
  const shortcutHint = document.getElementById("shortcutHint");
  const reshuffleBtn = document.getElementById("reshuffleBtn");

  if (reshuffleBtn) {
    if (state.setFilter === "mixed_mock") {
      reshuffleBtn.style.display = "";
      reshuffleBtn.textContent = "🔄 重新抽題";
    } else if (state.setFilter === "mixed_all") {
      reshuffleBtn.style.display = "";
      reshuffleBtn.textContent = "🔄 重新洗牌";
    } else {
      reshuffleBtn.style.display = "none";
    }
  }

  if (state.curIdx >= list.length) {
    state.curIdx = Math.max(0, list.length - 1);
  }

  document.getElementById("progressPill").textContent = list.length
    ? `${state.curIdx + 1} / ${list.length}`
    : "0 / 0";

  submitWrap.style.display =
    state.mode === "exam" && list.length > 0 && !state.examSubmitted ? "block" : "none";

  if (state.mode === "exam" && state.examSubmitted && state.examScore) {
    const { ok, total, pct } = state.examScore;
    scoreBox.style.display = "block";
    scoreBox.className = "explain-box " + (pct >= 60 ? "ok" : "bad");
    scoreBox.textContent = `模考成績：${ok} / ${total} 題（${pct}%）\n已將作答記錄同步至錯題統計，可點選題號查看解析與中譯！`;
  } else {
    scoreBox.style.display = "none";
  }

  grid.innerHTML = "";
  list.forEach((q, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "q-dot" + (idx === state.curIdx ? " cur" : "");
    btn.textContent = String(idx + 1);
    if (state.mode === "practice") {
      const picked = progress.answers[q.id];
      if (picked !== undefined) {
        btn.classList.add(picked === q.answer ? "done-ok" : "done-bad");
      }
    } else {
      const picked = state.examAnswers[q.id];
      if (state.examSubmitted) {
        if (picked !== undefined) {
          btn.classList.add(picked === q.answer ? "done-ok" : "done-bad");
        }
      } else if (picked !== undefined) {
        btn.classList.add("done-pick");
      }
    }
    btn.addEventListener("click", () => callbacks.onJump(idx));
    grid.appendChild(btn);
  });

  if (!list.length) {
    if (shortcutHint) {
      shortcutHint.innerHTML =
        "快捷鍵：<code>1~4</code> 選答案 · <code>← / →</code> 換題 · <code>S</code> 星標 · <code>F</code> 切換假名";
    }
    area.innerHTML = `
      <div style="text-align:center; padding:40px 10px; color:var(--muted);">
        <p style="font-size:1.1rem; font-weight:600;">目前篩選條件下沒有題目</p>
        <p>若是「錯題本」或「星標題」尚無題目，代表目前沒有錯題或尚未標記！請切換其他模擬回數繼續刷題。</p>
      </div>
    `;
    return;
  }

  const q = list[state.curIdx];
  const options = Array.isArray(q.options) ? q.options : [];
  if (shortcutHint && options.length > 0) {
    const rangeText = options.length > 1 ? `1~${options.length}` : "1";
    shortcutHint.innerHTML = `快捷鍵：<code>${rangeText}</code> 選答案 · <code>← / →</code> 換題 · <code>S</code> 星標 · <code>F</code> 切換假名`;
  }

  const picked =
    state.mode === "practice" ? progress.answers[q.id] : state.examAnswers[q.id];
  const showExplain =
    (state.mode === "practice" && picked !== undefined) ||
    (state.mode === "exam" && state.examSubmitted);
  const starred = Boolean(progress.stars[q.id]);
  const lessonLabel = getLessonLabel(bank, q.lesson);
  const passage =
    q.type === "cloze" && q.passage_id ? bank.passages?.[q.passage_id] || null : null;

  let html = `
    <div class="q-meta">
      <div class="q-tags">
        <span class="tag">${escapeHtml(q.id)}</span>
        <span class="tag">${escapeHtml(q.section)}</span>
        ${lessonLabel ? `<span class="tag">${escapeHtml(lessonLabel)}</span>` : ""}
        ${
          showExplain && (q.grammar_pattern_ruby || q.grammar_pattern)
            ? q.grammar_id === null
              ? `<span class="tag tag-vocab">語彙考點：${renderRuby(q.grammar_pattern_ruby || q.grammar_pattern)}</span>`
              : `<span class="tag tag-warn">文法考點：${renderRuby(q.grammar_pattern_ruby || q.grammar_pattern)}</span>`
            : ""
        }
      </div>
      <button type="button" class="star-btn ${starred ? "starred" : ""}" id="starBtn">
        ${starred ? "⭐ 已星標" : "☆ 加入星標"}
      </button>
    </div>
  `;

  if (passage) {
    const marker = q.blank_marker || `【 ${q.num} 】`;
    html += `
      <div class="passage-box">
        <div class="passage-title">📖 ${passage.title ? renderRuby(passage.title) : "閱讀文章"}</div>
        ${highlightPassage(passage.body, marker)}
      </div>
    `;
  }

  html += `<div class="q-prompt">${renderRuby(q.prompt)}</div>`;
  html += `<div class="options">`;
  options.forEach((opt, i) => {
    let cls = "opt-btn";
    if (showExplain) {
      if (i === q.answer) cls += " correct";
      else if (i === picked) cls += " wrong";
    } else if (i === picked) {
      cls += " selected";
    }
    const disabled = state.mode === "exam" && state.examSubmitted ? "disabled" : "";
    html += `
      <button type="button" class="${cls}" data-opt="${i}" ${disabled}>
        <span class="opt-idx">${i + 1}</span>
        <span>${renderRuby(opt)}</span>
      </button>
    `;
  });
  html += `</div>`;

  if (showExplain) {
    const isOk = picked === q.answer;
    html += `<div class="explain-box ${isOk ? "ok" : "bad"}">`;
    if (q.translation) {
      html += `<div class="trans-banner"><span class="trans-title">【中譯】</span>${escapeHtml(q.translation)}</div>`;
    }
    if (q.type === "star_order") {
      html += renderStarOrderBreakdown(q);
      if (q.assembled_ruby) {
        html += `<div class="star-assembled"><strong>【完整句（含讀音）】</strong><br>${renderRuby(q.assembled_ruby)}</div>`;
      }
    }
    if (q.explanation) {
      html += `<div class="explain-detail">${escapeHtml(q.explanation)}</div>`;
    }
    if (passage?.full_translation) {
      html += `<details class="full-trans-details"><summary>📄 展開閱讀整篇短文完整中譯</summary><p style="margin:6px 0 0;">${escapeHtml(passage.full_translation)}</p></details>`;
    }
    html += `</div>`;
  }

  html += `
    <div class="nav-row">
      <button type="button" class="btn" id="prevBtn" ${state.curIdx === 0 ? "disabled" : ""}>← 上一題</button>
      <div style="display:flex; gap:8px;">
        ${
          state.mode === "practice" && picked !== undefined
            ? `<button type="button" class="btn" id="clearOneBtn">重做本題</button>`
            : ""
        }
        <button type="button" class="btn btn-primary" id="nextBtn" ${state.curIdx >= list.length - 1 ? "disabled" : ""}>下一題 →</button>
      </div>
    </div>
  `;

  area.innerHTML = html;

  area.querySelector("#starBtn")?.addEventListener("click", () => callbacks.onToggleStar(q.id));
  area.querySelectorAll("[data-opt]").forEach((btn) => {
    btn.addEventListener("click", () => callbacks.onChooseOption(Number(btn.dataset.opt)));
  });
  area.querySelector("#prevBtn")?.addEventListener("click", () => callbacks.onPrev());
  area.querySelector("#nextBtn")?.addEventListener("click", () => callbacks.onNext(list.length));
  area.querySelector("#clearOneBtn")?.addEventListener("click", () => callbacks.onClearOne(q.id));
}
