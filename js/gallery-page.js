import { loadDatabase } from "./data.js";
import { escapeHtml, personHref, photoSrc, safeHttpUrl, isFamilySearchUrl } from "./format.js";
import { loadJson, BRANCH_ORDER } from "./family.js";

const content = document.querySelector("#content");
let db = null;
let learn = null;
let portraits = { people: {} };
let items = [];
let branch = "all";
let kind = "all";

const KINDS = [
  ["portrait", "Portraits"],
  ["headstone", "Headstones and monuments"],
  ["record", "Records and documents"],
  ["other", "Other pictures"],
];

function kindOf(filename) {
  for (const entry of Object.values(portraits.people || {})) {
    if (entry.file === filename) {
      if (entry.kind === "record") return "record";
      if (entry.kind === "portrait") return "portrait";
      return "headstone";
    }
  }
  const f = filename.toLowerCase();
  if (/obituary-portrait/.test(f)) return "portrait";
  if (/headstone|monument|statue|stone/.test(f)) return "headstone";
  if (/familysearch|index|census|draft|obituary|list-of-residents|record|screenshot/.test(f)) return "record";
  return "other";
}

const KIND_ONE = { portrait: "Portrait", headstone: "Headstone or monument", record: "Record or document", other: "Picture" };
function kindLabel(k) {
  return KIND_ONE[k] || "Picture";
}

function build() {
  const map = new Map();
  for (const p of db.named) {
    for (const ph of p.photos || []) {
      if (!ph?.filename) continue;
      if (!map.has(ph.filename)) map.set(ph.filename, { file: ph.filename, caption: ph.caption || "", source_url: ph.source_url, people: [], branches: new Set() });
      const it = map.get(ph.filename);
      it.people.push(p);
      for (const b of learn?.branches?.[p.id] || []) it.branches.add(b);
    }
  }
  items = [...map.values()].map((it) => ({ ...it, kind: kindOf(it.file) }));
  items.sort((a, b) => a.file.localeCompare(b.file));
}

function visible() {
  return items.filter((it) => (branch === "all" || it.branches.has(branch)) && (kind === "all" || it.kind === kind));
}

function renderGrid() {
  const list = visible();
  document.querySelector("#gal-count").textContent = list.length + " of " + items.length + " pictures shown.";
  document.querySelector("#gal-grid").innerHTML = list.map((it) =>
    '<figure class="gal-item"><button type="button" data-photo="' + escapeHtml(it.file) + '"><img src="' + escapeHtml(photoSrc(it.file)) + '" alt="' + escapeHtml(it.caption || "Saved picture") + '" loading="lazy"></button>' +
    '<figcaption><span class="gal-kind">' + escapeHtml(kindLabel(it.kind)) + "</span>" + escapeHtml(shortCaption(it.caption)) +
    '<span class="gal-people">' + it.people.map((p) => '<a href="' + personHref(p.id) + '">' + escapeHtml(p.name) + "</a>").join(", ") + "</span></figcaption></figure>").join("");
}

function shortCaption(c) {
  const text = (c || "").replace(/\s+/g, " ").trim();
  if (text.length <= 150) return text;
  const cut = text.slice(0, 150);
  const stop = cut.lastIndexOf(". ");
  return stop > 60 ? cut.slice(0, stop + 1) : cut.replace(/\s+\S*$/, "") + "…";
}

function render() {
  document.title = "Pictures · Ralston Family Tree";
  content.innerHTML = '<p class="kicker">Pictures and records</p><h1>Pictures</h1>' +
    "<p>Every saved picture on this site: headstones, monuments, portraits and copies of records. Tap a picture to see it larger. The names under each picture open those people’s pages.</p>" +
    '<div class="gal-controls" role="group" aria-label="Show a branch"><button type="button" class="chip-btn" data-branch="all" aria-pressed="true">All branches</button>' +
    BRANCH_ORDER.map((b) => '<button type="button" class="chip-btn" data-branch="' + b + '" aria-pressed="false">' + b + "</button>").join("") + "</div>" +
    '<div class="gal-controls" role="group" aria-label="Show a kind of picture"><button type="button" class="chip-btn" data-kind="all" aria-pressed="true">All kinds</button>' +
    KINDS.map(([k, label]) => '<button type="button" class="chip-btn" data-kind="' + k + '" aria-pressed="false">' + label + "</button>").join("") + "</div>" +
    '<p class="section-hint" id="gal-count"></p><div class="gal-grid" id="gal-grid"></div>' +
    '<p class="site-foot">Headstone photographs are Find a Grave contributor images; record images are FamilySearch or memorial-page captures. Living relatives are not shown.</p>';
  renderGrid();
}

const dialog = document.querySelector("#lightbox");
let current = [];
let index = 0;

function show(i) {
  if (!current.length) return;
  index = (i + current.length) % current.length;
  const it = current[index];
  document.querySelector("#lightbox-img").src = photoSrc(it.file);
  document.querySelector("#lightbox-img").alt = it.caption;
  document.querySelector("#lightbox-caption").textContent = it.caption;
  const src = document.querySelector("#lightbox-source");
  const url = safeHttpUrl(it.source_url);
  src.hidden = !url;
  if (url) { src.href = url; src.textContent = isFamilySearchUrl(url) ? "Original at FamilySearch (optional; free account needed)" : "Original source"; }
  if (!dialog.open) dialog.showModal();
}

content.addEventListener("click", (event) => {
  const b = event.target.closest("[data-branch]");
  if (b) {
    branch = b.dataset.branch;
    for (const x of content.querySelectorAll("[data-branch]")) x.setAttribute("aria-pressed", String(x === b));
    renderGrid();
    return;
  }
  const k = event.target.closest("[data-kind]");
  if (k) {
    kind = k.dataset.kind;
    for (const x of content.querySelectorAll("[data-kind]")) x.setAttribute("aria-pressed", String(x === k));
    renderGrid();
    return;
  }
  const btn = event.target.closest("[data-photo]");
  if (btn) {
    current = visible();
    show(current.findIndex((it) => it.file === btn.dataset.photo));
  }
});

document.querySelector("#lightbox-close")?.addEventListener("click", () => dialog.close());

Promise.all([loadDatabase(), loadJson("learn").catch(() => null), fetch(new URL("../data/portraits.json", import.meta.url)).then((r) => r.json()).catch(() => ({ people: {} }))])
  .then(([database, l, pr]) => { db = database; learn = l; portraits = pr; build(); render(); })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
