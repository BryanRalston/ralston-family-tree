import { loadDatabase } from "./data.js";
import {
  escapeHtml,
  imagesForFact,
  lifespan,
  photoSrc,
  safeHttpUrl,
  isFamilySearchUrl,
  sourceLinkText,
  unusedPhotos,
} from "./format.js";
import { loadPortraits, portraitFor, portraitHtml, portraitTag } from "./portraits.js";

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
  "CONFIRMED-BY-OBITUARY": ["Records found", "b-confirmed"],
  PROBABLE: ["Probable", "b-tree"],
  "TREE-REPORTED": ["From online trees", "b-tree"],
  "FAMILY-REPORTED": ["Family memory", "b-family"],
  GUESS: ["Best guess", "b-guess"],
};

const $ = (id) => document.getElementById(id);
let db = null;
let portraits = { people: {} };

function allNamedPhotos() {
  const list = [];
  const seen = new Set();
  if (!db) return list;
  for (const person of db.people || []) {
    if (person.living) continue;
    for (const photo of person.photos || []) {
      if (!photo?.filename || seen.has(photo.filename)) continue;
      seen.add(photo.filename);
      list.push(photo);
    }
  }
  return list;
}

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
  for (const k of ["CONFIRMED", "CONFIRMED-BY-OBITUARY", "PROBABLE", "FAMILY-REPORTED", "TREE-REPORTED", "GUESS"]) {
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

function sourceLink(source) {
  const url = safeHttpUrl(source?.url);
  const label = escapeHtml(sourceLinkText(source));
  const extra = isFamilySearchUrl(url) ? ` class="fs-link"` : "";
  if (!url) return `<span>${label}</span>`;
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"${extra}>${label}</a>`;
}

function thumbButton(photo, personId) {
  const caption = escapeHtml(photo.caption || "Saved copy of this record");
  return `<button type="button" class="src-thumb" data-open-photo="${escapeHtml(personId)}" data-photo-file="${escapeHtml(photo.filename)}" aria-label="View saved copy: ${caption}"><img src="${escapeHtml(photoSrc(photo.filename))}" alt="${caption}"></button>`;
}

function factImages(fact, person) {
  const photos = imagesForFact(fact, person.photos || [], allNamedPhotos());
  if (!photos.length) return "";
  const thumbs = photos.map((photo) => thumbButton(photo, person.id)).join("");
  return `<div class="src-pics"><p class="src-pics-label">Saved copy on this site</p><div class="src-thumbs">${thumbs}</div></div>`;
}

function sourcesPanel(person) {
  const facts = person.facts || [];
  const leftovers = unusedPhotos(person.photos || [], facts, allNamedPhotos());
  if (!facts.length && !person.short_bio && !leftovers.length) return "";
  const items = facts.map((fact) => {
    const [text, cls] = LABELS[fact.confidence] || ["", ""];
    const links = (fact.sources || []).map(sourceLink).join(" · ");
    return `<li><span class="badge ${cls}">${text}</span> ${escapeHtml(fact.text)}${factImages(fact, person)}${links ? `<div class="src">${links}</div>` : ""}</li>`;
  }).join("");
  const extra = leftovers.length
    ? `<div class="src-pics leftover"><p class="src-pics-label">Other saved pictures</p><div class="src-thumbs">${leftovers.map((photo) => thumbButton(photo, person.id)).join("")}</div></div>`
    : "";
  return `<details class="sources"><summary>Show sources</summary>
    ${person.short_bio ? `<p class="bio">${escapeHtml(person.short_bio)}</p>` : ""}
    ${items ? `<ul>${items}</ul>` : ""}
    ${extra}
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
  else if (canOpen) openButton = `<button type="button" class="open" data-open="${escapeHtml(person.id)}" aria-expanded="${selected}">${selected ? "Hide their parents ↓" : "See their parents ↑"}</button>`;
  const pic = portraitFor(portraits, person);
  const head = `<div class="card-head"><h3>${escapeHtml(person.name)}</h3>${overallBadge(person)}</div>
    ${years ? `<p class="years">${escapeHtml(years)}</p>` : ""}
    ${place ? `<p class="place">${placeLabel}${escapeHtml(place)}</p>` : ""}`;
  const top = pic
    ? `<div class="card-top">${portraitHtml(pic, person, { size: "md" })}<div class="card-top-text">${head}${portraitTag(pic)}</div></div>`
    : head;
  return `<article class="card ${sexClass}${selected ? " is-selected" : ""}">
    ${top}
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
    const pic = portraitFor(portraits, p);
    return `<a class="branch-card${pic ? " has-pic" : ""}" href="#${encodeURIComponent(b.id)}" data-branch>
      ${pic ? `<span class="branch-pic">${portraitHtml(pic, p, { size: "lg", clickable: false })}</span>` : ""}
      <span class="branch-text"><span class="family">The ${escapeHtml(b.family)} branch</span>
      <span class="who">${escapeHtml(p.name)}</span>
      <span class="years">${escapeHtml(lifespan(p))}</span>
      <span class="blurb">Families: ${escapeHtml(b.blurb)}</span>
      <span class="go">Explore ›</span></span>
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
  let link = document.getElementById("branch-overview");
  if (!link) {
    link = document.createElement("p");
    link.id = "branch-overview";
    link.className = "branch-overview";
    $("branch-help").after(link);
  }
  link.innerHTML = `<a href="branches.html?b=${encodeURIComponent(branch.family.toLowerCase())}">Read the overview of the ${escapeHtml(branch.family)} branch ›</a>`;
  // Oldest known ancestors at the top, then down generation by generation to the
  // great-grandparent at the bottom. `opened` lists the chain from the
  // great-grandparent back to the person whose parents are shown highest.
  const rows = [];
  opened.forEach((id, index) => {
    const person = db.byId.get(id);
    const parents = namedParents(person);
    if (!parents.length) return;
    rows.push({ step: index + 1, child: person, parents });
  });
  rows.reverse();
  const html = rows.map(({ step, child, parents }) => `<li class="gen"><p class="gen-label">Parents of ${escapeHtml(child.name)} <span class="gen-sub">· ${generationName(step)}</span></p>
      <div class="row${parents.length === 1 ? " one" : ""}">${parents.map((p) => personCard(p, { selected: opened.includes(p.id) })).join("")}</div></li>`);
  html.push(`<li class="gen"><p class="gen-label">${generationName(0)} of the Ralston kids</p>
    <div class="row one">${personCard(root, { canOpen: false })}</div></li>`);
  $("ladder").innerHTML = html.join("");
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
    rows[0]?.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (scrollTarget !== "keep") {
    window.scrollTo(0, 0);
  }
  scrollTarget = null;
});

const lightbox = document.querySelector("#lightbox");
const lightboxImage = document.querySelector("#lightbox-img");
const lightboxCaption = document.querySelector("#lightbox-caption");
const lightboxSource = document.querySelector("#lightbox-source");

document.addEventListener("click", (event) => {
  const picButton = event.target.closest("[data-portrait-file]");
  if (picButton && db && lightbox) {
    const person = db.byId.get(picButton.dataset.portraitPerson);
    const entry = portraitFor(portraits, person);
    const photo = (person?.photos || []).find((item) => item.filename === picButton.dataset.portraitFile);
    if (!entry || !photo) return;
    const caption = photo.caption || entry.label || "Saved picture";
    lightboxImage.src = photoSrc(photo.filename);
    lightboxImage.alt = caption;
    lightboxCaption.textContent = `${entry.label}: ${caption}`;
    const url = safeHttpUrl(photo.source_url);
    if (url) {
      lightboxSource.hidden = false;
      lightboxSource.href = url;
      lightboxSource.textContent = /familysearch\.org/i.test(url)
        ? "Original at FamilySearch (free account needed to view)"
        : "Original source";
    } else {
      lightboxSource.hidden = true;
      lightboxSource.removeAttribute("href");
    }
    if (!lightbox.open) lightbox.showModal();
    return;
  }
  const button = event.target.closest("[data-open-photo]");
  if (!button || !db || !lightbox) return;
  const person = db.byId.get(button.dataset.openPhoto);
  const file = button.dataset.photoFile;
  const photo = (person?.photos || []).find((item) => item.filename === file)
    || allNamedPhotos().find((item) => item.filename === file);
  if (!photo) return;
  const caption = photo.caption || "Saved copy of this record";
  lightboxImage.src = photoSrc(photo.filename);
  lightboxImage.alt = caption;
  lightboxCaption.textContent = caption;
  const url = safeHttpUrl(photo.source_url);
  if (url) {
    lightboxSource.hidden = false;
    lightboxSource.href = url;
    lightboxSource.textContent = /familysearch\.org/i.test(url)
      ? "Original at FamilySearch (free account needed to view)"
      : "Original source";
  } else {
    lightboxSource.hidden = true;
    lightboxSource.removeAttribute("href");
  }
  if (!lightbox.open) lightbox.showModal();
});

document.querySelector("#lightbox-close")?.addEventListener("click", () => lightbox.close());

loadDatabase()
  .then(async (database) => {
    db = database;
    portraits = await loadPortraits();
    renderHome();
    route();
  })
  .catch((error) => {
    $("branches").innerHTML = `<p class="status">Sorry, the family record did not load. ${escapeHtml(error.message)}</p>`;
  });
