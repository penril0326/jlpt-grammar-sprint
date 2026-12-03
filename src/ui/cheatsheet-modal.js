import { escapeHtml, renderRuby } from "../ruby.js";

let currentBankRef = null;

function getLessonLabel(bank, lessonId) {
  const lessons = bank?.lessons || [];
  const found = lessons.find((l) => String(l.id) === String(lessonId));
  return found ? found.label : `第${lessonId}課`;
}

function noticeIcon(type) {
  if (type === "danger" || type === "error") return "❗";
  if (type === "info") return "ℹ️";
  return "⚠️";
}

function noticeClass(type) {
  if (type === "danger" || type === "error") return "bad";
  if (type === "info") return "info";
  return "warn";
}

export function renderCheatSheet(bank) {
  if (!bank || !Array.isArray(bank.grammar)) return;
  const csLessonFilter = document.getElementById("csLessonFilter");
  const csSearch = document.getElementById("csSearch");
  const tbody = document.getElementById("csTableBody");

  const lf = csLessonFilter ? csLessonFilter.value : "all";
  const kw = (csSearch ? csSearch.value : "").trim().toLowerCase();

  const rows = bank.grammar.filter((g) => {
    if (lf !== "all" && String(g.lesson) !== lf) return false;
    if (!kw) return true;
    const hay = `${g.pattern || ""} ${g.connection || ""} ${g.meaning || ""} ${g.note || ""}`.toLowerCase();
    return hay.includes(kw);
  });

  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center; padding:24px; color:var(--muted);">
          找不到符合條件的文法項目，請調整篩選課別或搜尋關鍵字。
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = rows
    .map(
      (g) => `
      <tr>
        <td><span class="tag">${escapeHtml(getLessonLabel(bank, g.lesson))}</span></td>
        <td style="line-height:2.0;"><strong>${renderRuby(g.pattern_ruby || g.pattern)}</strong></td>
        <td>${escapeHtml(g.connection || "")}</td>
        <td>
          <div><strong>${escapeHtml(g.meaning || "")}</strong></div>
          ${g.note ? `<div style="color:var(--muted); font-size:0.82rem;">${escapeHtml(g.note)}</div>` : ""}
        </td>
      </tr>
    `
    )
    .join("");
}

export function configureCheatSheetForBank(bank) {
  currentBankRef = bank;
  const cheatBtn = document.getElementById("cheatSheetBtn");
  const cheatDlg = document.getElementById("cheatDialog");
  const titleEl = document.getElementById("cheatDialogTitle");
  const noticesEl = document.getElementById("csNotices");
  const csLessonFilter = document.getElementById("csLessonFilter");
  const csSearch = document.getElementById("csSearch");

  const grammarList = Array.isArray(bank?.grammar) ? bank.grammar : [];
  if (!bank || grammarList.length === 0) {
    cheatBtn.style.display = "none";
    if (cheatDlg && cheatDlg.open) cheatDlg.close();
    return;
  }

  cheatBtn.style.display = "";
  cheatBtn.textContent = `📖 ${grammarList.length} 文法速查表`;
  titleEl.textContent = `📖 ${bank.meta?.cheatsheetTitle || "核心文法速查表"}`;

  // Render meta notices dynamically
  const notices = Array.isArray(bank.meta?.notices) ? bank.meta.notices : [];
  if (notices.length > 0) {
    noticesEl.style.display = "grid";
    noticesEl.innerHTML = notices
      .map(
        (n) => `
        <div class="explain-box ${noticeClass(n.type)}">
          ${noticeIcon(n.type)} ${n.title ? `<strong>${renderRuby(n.title)}</strong>：` : ""}${renderRuby(n.body || "")}
        </div>
      `
      )
      .join("");
  } else {
    noticesEl.style.display = "none";
    noticesEl.innerHTML = "";
  }

  // Populate lesson filter
  const lessons = Array.isArray(bank.lessons) ? bank.lessons : [];
  csLessonFilter.innerHTML = `<option value="all">全部課別</option>`;
  if (lessons.length > 0) {
    csLessonFilter.style.display = "";
    for (const l of lessons) {
      const opt = document.createElement("option");
      opt.value = String(l.id);
      opt.textContent = l.label;
      csLessonFilter.appendChild(opt);
    }
  } else {
    csLessonFilter.style.display = "none";
  }
  csLessonFilter.value = "all";
  csSearch.value = "";
}

export function initCheatSheetModal() {
  const cheatDlg = document.getElementById("cheatDialog");
  const cheatBtn = document.getElementById("cheatSheetBtn");
  const closeBtn = document.getElementById("closeCheatBtn");
  const csLessonFilter = document.getElementById("csLessonFilter");
  const csSearch = document.getElementById("csSearch");

  cheatBtn.addEventListener("click", () => {
    if (!currentBankRef) return;
    renderCheatSheet(currentBankRef);
    cheatDlg.showModal();
  });

  closeBtn.addEventListener("click", () => cheatDlg.close());
  csLessonFilter.addEventListener("change", () => renderCheatSheet(currentBankRef));
  csSearch.addEventListener("input", () => renderCheatSheet(currentBankRef));
}
