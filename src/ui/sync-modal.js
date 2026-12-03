import {
  buildExportJson,
  decodeProgressPayload,
  encodeProgressCode,
  mergeImportedProgress,
} from "../storage.js";

function summarizeStore(store, manifest) {
  const levels = store.levels || {};
  const labelMap = new Map();
  for (const lv of manifest?.levels || []) {
    labelMap.set(lv.id, lv.label);
  }

  let totalAnswers = 0;
  let totalStars = 0;
  const parts = [];

  for (const [lvId, entry] of Object.entries(levels)) {
    const aCount = Object.keys(entry?.answers || {}).length;
    const sCount = Object.values(entry?.stars || {}).filter(Boolean).length;
    if (aCount > 0 || sCount > 0) {
      totalAnswers += aCount;
      totalStars += sCount;
      const label = labelMap.get(lvId) || lvId.toUpperCase();
      parts.push(`${label}：${aCount} 題作答 / ${sCount} 星標`);
    }
  }

  if (totalAnswers === 0 && totalStars === 0) {
    return "0 題已作答・0 題星標";
  }
  return `${totalAnswers} 題已作答・${totalStars} 題星標（${parts.join("；")}）`;
}

export function initSyncModal({ state, getValidLevelIds, onImportApplied }) {
  const syncDlg = document.getElementById("syncDialog");
  const syncBtn = document.getElementById("syncBtn");
  const closeSyncBtn = document.getElementById("closeSyncBtn");
  const copyCodeBtn = document.getElementById("copyCodeBtn");
  const downloadJsonBtn = document.getElementById("downloadJsonBtn");
  const applyImportBtn = document.getElementById("applyImportBtn");
  const importFileInput = document.getElementById("importFileInput");
  const exportCodeBox = document.getElementById("exportCodeBox");
  const importInput = document.getElementById("importInput");
  const copyStatus = document.getElementById("copyStatus");
  const importMsg = document.getElementById("importMsg");
  const summaryText = document.getElementById("syncSummaryText");

  function refreshSyncModal() {
    summaryText.textContent = summarizeStore(state.store, state.manifest);
    exportCodeBox.value = encodeProgressCode(state.store);
    copyStatus.textContent = "";
    importMsg.textContent = "";
  }

  syncBtn.addEventListener("click", () => {
    refreshSyncModal();
    syncDlg.showModal();
  });

  closeSyncBtn.addEventListener("click", () => syncDlg.close());

  copyCodeBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(exportCodeBox.value);
      copyStatus.textContent = "✅ 已複製進度碼！";
    } catch {
      exportCodeBox.focus();
      exportCodeBox.select();
      document.execCommand("copy");
      copyStatus.textContent = "✅ 已選取並複製進度碼！";
    }
  });

  downloadJsonBtn.addEventListener("click", () => {
    const payload = buildExportJson(state.store);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jlpt-grammar-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  function applyImportedData(rawText) {
    try {
      const parsed = decodeProgressPayload(rawText, {
        bankCache: state.bankCache,
        validLevelIds: getValidLevelIds(),
      });
      const modeInput = document.querySelector('input[name="importMode"]:checked');
      const mode = modeInput ? modeInput.value : "merge";

      mergeImportedProgress(state.store, parsed, mode);
      if (onImportApplied) onImportApplied();
      refreshSyncModal();

      const { answerCount, starCount, levelCount } = parsed.stats;
      importMsg.style.color = "var(--ok)";
      importMsg.textContent = `✅ 匯入成功（${mode === "merge" ? "已合併" : "已覆蓋"} ${levelCount} 個級別、共 ${answerCount} 題作答與 ${starCount} 題星標紀錄）！`;
    } catch (err) {
      importMsg.style.color = "var(--bad)";
      importMsg.textContent = `❌ 匯入失敗：${err?.message || "無法解析進度碼或檔案"}`;
    }
  }

  applyImportBtn.addEventListener("click", () => {
    applyImportedData(importInput.value);
  });

  importFileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      importInput.value = text;
      applyImportedData(text);
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  return { refreshSyncModal };
}
