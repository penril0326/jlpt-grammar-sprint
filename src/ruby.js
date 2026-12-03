/**
 * Ruby furigana rendering and HTML escaping helpers.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderRuby(text) {
  if (!text) return "";
  const str = String(text);
  const re = /\{([^{}|]+)\|([^{}|]+)\}/g;
  let out = "";
  let last = 0;
  let match;
  while ((match = re.exec(str)) !== null) {
    if (match.index > last) {
      out += escapeHtml(str.slice(last, match.index));
    }
    out += `<ruby>${escapeHtml(match[1])}<rt>${escapeHtml(match[2])}</rt></ruby>`;
    last = re.lastIndex;
  }
  if (last < str.length) {
    out += escapeHtml(str.slice(last));
  }
  return out;
}

export function highlightPassage(text, marker) {
  if (!text) return "";
  const escapedMarker = marker ? escapeHtml(marker) : "";
  return String(text)
    .split("\n")
    .map((line) => {
      let rendered = renderRuby(line);
      if (escapedMarker) {
        rendered = rendered
          .split(escapedMarker)
          .join(`<span class="blank-hl">${escapedMarker}</span>`);
      }
      return `<p>${rendered}</p>`;
    })
    .join("");
}

/**
 * Returns searchable text containing both plain base text (kanji) and ruby readings
 * so searching either kanji or hiragana matches `{漢字|かな}` strings.
 */
export function extractSearchText(text) {
  if (!text) return "";
  const str = String(text);
  const re = /\{([^{}|]+)\|([^{}|]+)\}/g;
  const plainBase = str.replace(re, "$1");
  const plainReading = str.replace(re, "$2");
  return plainBase === plainReading ? plainBase : `${plainBase} ${plainReading}`;
}
