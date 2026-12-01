import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan } from "./format.js";

// The four branches start at the Ralston kids' great-grandparents on their dad's side.
// Only deceased, named people are used; living relatives are never shown here.
const BRANCHES = [
  { id: "john-j-ralston-sr", family: "Ralston", blurb: "Ralston · Emerson · Kahl · McAuliffe · Haberle" },
  { id: "mary-bernadette-barrett-ralston", family: "Barrett", blurb: "Barrett · Costello · Murphy · Rourke" },
  { id: "james-andrew-gusack", family: "Gusack", blurb: "Gusack (Guszak) · Sagadin · Nemeth" },
  { id: "lila-l-schaefer-gusack", family: "Schaefer", blurb: "Schaefer · Tackman · Carrier · Rautenberg" },
];

const LABELS = {
  CONFIRMED: ["Records found", "b-confirmed"],
  "TREE-REPORTED": ["From online trees", "b-tree"],
  "FAMILY-REPORTED": ["Family memory", "b-family"],
  GUESS: ["Best guess", "b-guess"],
};

const $ = (id) => document.getElementById(id);
let db = null;

function shortPlace(place) {
  if (!place) return "";
  let text = String(place).split(/\s*[;(]/)[0].trim();
  text = text.replace(/[“”"]/g, "").replace(/,\s*$/, "");
  return text.length > 60 ? text.slice(0, 57).trimEnd() + "…" : text;
}

function oneLine(person) {
  const bio = (person.short_bio || "").replace(/\s+/g, " ").trim();
  if (!bio) return "";
  // First sentence, without stopping at initials ("Eileen M.") or "Sr." / "Jr." / "St.".
  const re = /[.!?](\s|$)/g;
  let line = bio;
  let m;
  while ((m = re.exec(bio))) {
    const before = bio.slice(0, m.index);
    const word = before.split(/\s/).pop() || "";
    if (/^[A-Z]$/.test(word) || /^(Sr|Jr|St|Mr|Mrs|Dr|Co|Rev|Ste|Mt)$/.test(word) || /\(\w*$/.test(word)) continue;
    line = bio.slice(0, m.index + 1);
    break;
  }
  if (line.length > 160) line = line.slice(0, 157).replace(/\s+\S*$/, "") + "…";
  return line;
}

function overallBadge(person) {
  const facts = person.facts || [];
  const kinds = new Set(facts.map((f) => f.confidence));
  let key = null;
  for (const k of ["CONFIRMED", "FAMILY-REPORTED", "TREE-REPORTED", "GUESS"]) {
    if (kinds.has(k)) { key = k; break; }
  }
  if (!key) return "";
  const [text, cls] = LABELS[key];
  const counts = {};
  for (const f of facts) counts[f.confidence] = (counts[f.confidence] || 0) + 1;
  const title = Object.entries(counts).map(([k, n]) => `${n} ${LABELS[k][0].toLowerCase()}`).join(", ");
  return `<span class="badge ${cls}" title="${escapeHtml(title)}">${text}</span>`;
}

function namedParents(person) {
  return (person.parents || []).map((id) => db.byId.get(id)).filter((p) => p && !p.living);
}

function sourcesPanel(person) {
  const facts = person.facts || [];
  if (!facts.length && !person.short_bio) return "";
  const items = facts.map((fact) => {
    const [text, cls] = LABELS[fact.confidence] || ["", ""];
    const links = (fact.sources || []).map((s) =>
      s.url
        ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a>`
        : `<span>${escapeHtml(s.title)}</span>`).join(" · ");
    return `<li><span class="badge ${cls}">${text}</span> ${escapeHtml(fact.text)}${links ? `<div class="src">${links}</div>` : ""}</li>`;
  }).join("");
  return `<details class="sources"><summary>Show sources</summary>
    ${person.short_bio ? `<p class="bio">${escapeHtml(person.short_bio)}</p>` : ""}
    ${items ? `<ul>${items}</ul>` : ""}
    <p class="full"><a href="person.html?id=${encodeURIComponent(person.id)}">Open the full record</a></p>
  </details>`;
}

function personCard(person, { selected = false, canOpen = true } = {}) {
  const years = lifespan(person);
  const place = shortPlace(person.birth?.place || person.death?.place);
  const placeLabel = person.birth?.place ? "Born in " : person.death?.place ? "Died in " : "";
  const parents = namedParents(person);
  const sexClass = person.sex === "M" ? "m" : person.sex === "F" ? "f" : "u";
  let openButton = "";
  if (!parents.length) openButton = `<p class="end">Parents not found yet</p>`;
  else if (canOpen) openButton = `<button type="button" class="open" data-open="${escapeHtml(person.id)}" aria-expanded="${selected}">${selected ? "Hide their parents ↑" : "See their parents ↓"}</button>`;
  return `<article class="card ${sexClass}${selected ? " is-selected" : ""}">
    <div class="card-head"><h3>${escapeHtml(person.name)}</h3>${overallBadge(person)}</div>
    ${years ? `<p class="years">${escapeHtml(years)}</p>` : ""}
    ${place ? `<p class="place">${placeLabel}${escapeHtml(place)}</p>` : ""}
    ${oneLine(person) ? `<p class="story">${escapeHtml(oneLine(person))}</p>` : ""}
    ${openButton}
    ${sourcesPanel(person)}
  </article>`;
}

function generationName(step) {
  const names = ["Great-grandparent", "Great-great-grandparents", "3× great-grandparents", "4× great-grandparents", "5× great-grandparents", "6× great-grandparents", "7× great-grandparents"];
  return names[step] || `${step}× great-grandparents`;
}

function renderHome() {
  $("branches").innerHTML = BRANCHES.map((b) => {
    const p = db.byId.get(b.id);
    if (!p || p.living) return "";
    return `<a class="branch-card" href="#${encodeURIComponent(b.id)}" data-branch>
      <span class="family">The ${escapeHtml(b.family)} branch</span>
      <span class="who">${escapeHtml(p.name)}</span>
      <span class="years">${escapeHtml(lifespan(p))}</span>
      <span class="blurb">Families: ${escapeHtml(b.blurb)}</span>
      <span class="go">Explore ›</span>
    </a>`;
  }).join("");
}

function readPath() {
  const parts = location.hash.replace(/^#/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (!parts.length) return null;
  const branch = BRANCHES.find((b) => b.id === parts[0]);
  if (!branch) return null;
  // "opened" lists people whose parents are shown. The branch's first person is always open,
  // and each later id must be a named parent of the one before it.
  const opened = [parts[0]];
  for (const id of parts.slice(1)) {
    const prev = db.byId.get(opened[opened.length - 1]);
    if (!namedParents(prev).some((p) => p.id === id)) break;
    opened.push(id);
  }
  return { branch, opened };
}

function renderBranch({ branch, opened }) {
  const root = db.byId.get(branch.id);
  $("branch-title").textContent = `The ${branch.family} branch`;
  const rows = [`<li class="gen"><p class="gen-label">${generationName(0)} of the Ralston kids</p>
    <div class="row one">${personCard(root, { canOpen: false })}</div></li>`];
  opened.forEach((id, index) => {
    const person = db.byId.get(id);
    const parents = namedParents(person);
    if (!parents.length) return;
    rows.push(`<li class="gen"><p class="gen-label">Parents of ${escapeHtml(person.name)} <span class="gen-sub">· ${generationName(index + 1)}</span></p>
      <div class="row${parents.length === 1 ? " one" : ""}">${parents.map((p) => personCard(p, { selected: opened.includes(p.id) })).join("")}</div></li>`);
  });
  $("ladder").innerHTML = rows.join("");
}

function route() {
  const state = db && readPath();
  $("home").hidden = Boolean(state);
  $("branch").hidden = !state;
  document.title = state ? `The ${state.branch.family} branch · Ralston Family Tree` : "Ralston Family Tree";
  if (state) renderBranch(state);
}

let scrollTarget = null;

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-open]");
  if (!button || !db) return;
  const id = button.dataset.open;
  const state = readPath();
  if (!state) return;
  const { opened } = state;
  let next;
  const at = opened.indexOf(id);
  if (at > 0) {
    next = opened.slice(0, at); // close this person and everything above them
    scrollTarget = "keep";
  } else {
    const childIndex = opened.findIndex((cid) => namedParents(db.byId.get(cid)).some((p) => p.id === id));
    next = opened.slice(0, childIndex + 1).concat(id);
    scrollTarget = "last";
  }
  location.hash = next.map(encodeURIComponent).join("/");
});

$("back-home").addEventListener("click", () => { location.hash = ""; });

window.addEventListener("hashchange", () => {
  route();
  if (scrollTarget === "last") {
    const rows = document.querySelectorAll("#ladder .gen");
    rows[rows.length - 1]?.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (scrollTarget !== "keep") {
    window.scrollTo(0, 0);
  }
  scrollTarget = null;
});

loadDatabase()
  .then((database) => {
    db = database;
    renderHome();
    route();
  })
  .catch((error) => {
    $("branches").innerHTML = `<p class="status">Sorry, the family record did not load. ${escapeHtml(error.message)}</p>`;
  });
