import { escapeHtml } from "../ruby.js";

function formatLevelTooltip(lv) {
  if (lv.status === "ready" && lv.stats) {
    const parts = [];
    if (lv.stats.questionCount) parts.push(`${lv.stats.questionCount} 題`);
    if (lv.stats.grammarCount) parts.push(`${lv.stats.grammarCount} 文法`);
    if (lv.stats.vocabCount) parts.push(`${lv.stats.vocabCount} 單字`);
    if (lv.stats.lessonCount) parts.push(`${lv.stats.lessonCount} 課`);
    return `${lv.label}：${parts.join("・")}`;
  }
  return lv.tagline ? `${lv.label}：${lv.tagline}` : lv.label;
}

export function renderLevelSwitcher(container, levels, currentLevelId, onSelectLevel) {
  if (!container) return;
  container.innerHTML = "";

  const label = document.createElement("span");
  label.className = "level-nav-label";
  label.textContent = "JLPT 級別";
  container.appendChild(label);

  for (const lv of levels || []) {
    const isReady = lv.status === "ready";
    const isActive = lv.id === currentLevelId;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "level-tab" + (isActive ? " active" : "") + (!isReady ? " coming-soon" : "");
    btn.dataset.level = lv.id;
    btn.setAttribute("aria-current", isActive ? "page" : "false");
    btn.title = formatLevelTooltip(lv);

    if (isReady) {
      btn.innerHTML = `<span class="level-pill-dot" aria-hidden="true"></span><span>${escapeHtml(lv.label)}</span>`;
    } else {
      btn.innerHTML = `<span>${escapeHtml(lv.label)}</span><span class="level-pill-status">準備中</span>`;
    }

    btn.addEventListener("click", () => onSelectLevel(lv.id));
    container.appendChild(btn);
  }
}

export function renderViewModeBar(container, levelInfo, activeView, onSelectView) {
  if (!container) return;
  if (!levelInfo || levelInfo.status !== "ready" || !levelInfo.courseUrl) {
    container.style.display = "none";
    container.innerHTML = "";
    return;
  }

  const qCount = levelInfo.stats?.questionCount ? `${levelInfo.stats.questionCount} 題` : "";
  const courseParts = [];
  if (levelInfo.stats?.lessonCount) courseParts.push(`${levelInfo.stats.lessonCount} 課`);
  if (levelInfo.stats?.vocabCount) courseParts.push(`${levelInfo.stats.vocabCount} 單字`);
  const courseMeta = courseParts.join("・");

  container.style.display = "";
  container.innerHTML = `
    <div class="view-mode-segmented" role="tablist" aria-label="學習模式切換">
      <button type="button" role="tab" aria-selected="${activeView === "quiz"}" class="view-mode-btn${activeView === "quiz" ? " active" : ""}" data-view="quiz">
        <span>✍️ 模擬刷題</span>
        ${qCount ? `<span class="view-mode-meta">${escapeHtml(qCount)}</span>` : ""}
      </button>
      <button type="button" role="tab" aria-selected="${activeView === "course"}" class="view-mode-btn${activeView === "course" ? " active" : ""}" data-view="course">
        <span>📖 完整教材</span>
        ${courseMeta ? `<span class="view-mode-meta">${escapeHtml(courseMeta)}</span>` : ""}
      </button>
    </div>
  `;

  container.querySelectorAll(".view-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      onSelectView(btn.dataset.view);
    });
  });
}

export function renderComingSoonView(container, levelInfo, readyLevels, onSelectLevel) {
  if (!container) return;
  const label = levelInfo?.label || "";
  const title = levelInfo?.title || `JLPT ${label} 文法衝刺刷題`;
  const tagline = levelInfo?.tagline || "題庫與文法整理準備中，敬請期待";

  container.innerHTML = `
    <section class="status-card">
      <div class="status-icon" aria-hidden="true">🚧</div>
      <div class="status-badge">教材題庫建置中</div>
      <h2>${escapeHtml(title)}</h2>
      <p class="status-tagline">${escapeHtml(tagline)}</p>
      <p style="color:var(--muted); font-size:0.9rem; margin:0;">
        本系統採用多級別題庫架構，待 ${escapeHtml(label)} 題庫資料整理完成後即可直接切換刷題，您目前的學習進度與設定皆會自動分級保存。
      </p>
      <div class="status-actions" id="comingSoonActions"></div>
    </section>
  `;

  const actions = container.querySelector("#comingSoonActions");
  if (actions && Array.isArray(readyLevels) && readyLevels.length > 0) {
    for (const lv of readyLevels) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary";
      const qCount = lv.stats?.questionCount ? `（${lv.stats.questionCount} 題）` : "";
      btn.textContent = `🚀 前往 ${lv.label} 開始學習${qCount}`;
      btn.addEventListener("click", () => onSelectLevel(lv.id));
      actions.appendChild(btn);
    }
  }
}

export function renderLoadingView(container, levelInfo, labelOverride) {
  if (!container) return;
  const label = labelOverride || (levelInfo?.label ? `${levelInfo.label} 題庫` : "資料");
  container.innerHTML = `
    <section class="status-card">
      <div class="spinner" aria-hidden="true"></div>
      <h2>正在載入 ${escapeHtml(label)}...</h2>
      <p class="status-tagline">請稍候片刻，系統正在讀取文法、單字與模擬試題資料。</p>
    </section>
  `;
}

export function renderErrorView(container, { title, message, isFileProtocol }, onRetry) {
  if (!container) return;
  const fileTipHtml = isFileProtocol
    ? `
      <div class="code-tip">
        <strong>💡 偵測到透過 <code>file://</code> 直接開啟本頁</strong><br>
        現代瀏覽器基於安全限制會阻擋 <code>file://</code> 讀取本地 JSON 題庫檔。請在專案目錄開啟終端機並啟動簡易本地伺服器：
        <pre>python3 -m http.server 8000</pre>
        接著於瀏覽器開啟 <code>http://localhost:8000</code> 即可正常使用！
      </div>
    `
    : "";

  container.innerHTML = `
    <section class="status-card">
      <div class="status-icon" aria-hidden="true">⚠️</div>
      <div class="status-badge error">載入失敗</div>
      <h2>${escapeHtml(title || "無法載入資料")}</h2>
      <p class="status-tagline">${escapeHtml(message || "讀取資料時發生錯誤，請確認網路或本地伺服器狀態。")}</p>
      ${fileTipHtml}
      <div class="status-actions">
        <button type="button" class="btn btn-primary" id="retryLoadBtn">🔄 重新嘗試載入</button>
      </div>
    </section>
  `;

  const retryBtn = container.querySelector("#retryLoadBtn");
  if (retryBtn && onRetry) {
    retryBtn.addEventListener("click", onRetry);
  }
}
