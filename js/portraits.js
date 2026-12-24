// Shared helpers for the small photos shown on people (added Dec 2026).
// Portraits come from data/portraits.json, which only lists deceased, named people.

const PORTRAITS_URL = new URL("../data/portraits.json", import.meta.url);
let pending = null;

export function loadPortraits() {
  if (!pending) {
    pending = fetch(PORTRAITS_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load portraits.json (${response.status}).`);
        return response.json();
      })
      .catch(() => ({ people: {}, kinds: {} })); // photos are optional; the page still works without them
  }
  return pending;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

export function portraitFor(portraits, person) {
  if (!person || person.living) return null;
  const entry = portraits?.people?.[person.id];
  return entry && entry.file ? entry : null;
}

export function isRecordOnly(entry) {
  return entry?.kind === "record";
}

// A small round photo. When clickable it opens the saved full-size picture.
export function portraitHtml(entry, person, { size = "md", clickable = true } = {}) {
  if (!entry) return "";
  const label = entry.label || "Picture";
  const alt = `${label} for ${person.name}`;
  const cls = `portrait portrait-${size} kind-${escapeHtml(entry.kind || "record")}`;
  const img = `<img src="${escapeHtml(entry.thumb)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" width="320" height="320">`;
  if (!clickable) return `<span class="${cls}" aria-hidden="true">${img}</span>`;
  return `<button type="button" class="${cls}" data-portrait-file="${escapeHtml(entry.file)}" data-portrait-person="${escapeHtml(person.id)}" aria-label="Enlarge: ${escapeHtml(alt)}">${img}</button>`;
}

export function portraitTag(entry) {
  if (!entry) return "";
  return `<span class="portrait-tag${isRecordOnly(entry) ? " is-record" : ""}">${escapeHtml(entry.label || "")}</span>`;
}
