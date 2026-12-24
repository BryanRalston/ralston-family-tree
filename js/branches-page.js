import { loadDatabase } from "./data.js";
import { escapeHtml, personHref, confidenceClass, photoSrc, safeHttpUrl, isFamilySearchUrl } from "./format.js";
import { loadPortraits, portraitFor, portraitHtml } from "./portraits.js";
import { loadJson, BRANCH_ORDER } from "./family.js";

const content = document.querySelector("#content");
let db = null;
let learn = null;
let timeline = null;
let places = null;
let stories = [];
let portraits = { people: {} };

function badge(conf) {
  return conf ? ' <span class="badge ' + confidenceClass(conf) + '">' + escapeHtml(conf) + "</span>" : "";
}

function members(branch) {
  return db.named.filter((p) => (learn.branches[p.id] || []).includes(branch));
}

function miniPerson(id) {
  const p = db.byId.get(id);
  if (!p || p.living) return "";
  const pic = portraitFor(portraits, p);
  return '<li><a href="' + personHref(id) + '"' + (pic ? "" : ' class="no-pic"') + ">" + (pic ? portraitHtml(pic, p, { size: "sm", clickable: false }) : "") + escapeHtml(p.name) + "</a></li>";
}

function tabs(active) {
  return '<nav class="branch-tabs" aria-label="Branches">' + BRANCH_ORDER.map((b) =>
    '<a class="chip-btn" href="branches.html?b=' + b.toLowerCase() + '"' + (b === active ? ' aria-current="page"' : "") + ">" + (b === active ? "<strong>" : "") + "The " + b + " branch" + (b === active ? "</strong>" : "") + "</a>").join("") + "</nav>";
}

function yearOf(p, k) {
  const d = p[k]?.date;
  const m = d && /^(\d{4})/.exec(d);
  return m ? Number(m[1]) : null;
}

function sortKey(p) {
  return yearOf(p, "birth") ?? (yearOf(p, "death") !== null ? yearOf(p, "death") - 60 : 9999);
}

function renderIndex() {
  document.title = "Family branches · Ralston Family Tree";
  content.innerHTML = '<p class="kicker">Four branches</p><h1>The family branches</h1>' +
    "<p>Each of the four great-grandparents starts a branch. Read how that line moved across places and generations.</p>" +
    '<div class="learn-cards">' + BRANCH_ORDER.map((b) => {
      const page = learn.branch_pages[b];
      const p = db.byId.get(page.start);
      const pic = portraitFor(portraits, p);
      return '<a class="learn-card" href="branches.html?b=' + b.toLowerCase() + '">' +
        (pic ? '<span>' + portraitHtml(pic, p, { size: "md", clickable: false }) + "</span>" : "") +
        '<span class="title">' + escapeHtml(page.title) + '</span><span class="desc">' + escapeHtml(page.summary) + "</span>" +
        '<span class="desc">' + members(b).length + " people in this branch</span></a>";
    }).join("") + "</div>";
}

function renderBranch(branch) {
  const page = learn.branch_pages[branch];
  document.title = page.title + " · Ralston Family Tree";
  const start = db.byId.get(page.start);
  const pic = portraitFor(portraits, start);
  const mem = members(branch);
  const ids = new Set(mem.map((p) => p.id));

  const ev = (timeline?.entries || []).filter((e) => (e.people || []).some((id) => ids.has(id)));
  const moves = ev.filter((e) => e.kind === "move");
  const years = ev.map((e) => e.year);
  const span = years.length ? Math.min(...years) + "–" + Math.max(...years) : "";

  const placeRows = [];
  for (const pl of places?.places || []) {
    const evs = (pl.events || []).filter((e) => ids.has(e.person));
    if (evs.length) placeRows.push({ pl, n: new Set(evs.map((e) => e.person)).size });
  }
  placeRows.sort((a, b) => b.n - a.n || a.pl.name.localeCompare(b.pl.name));

  const branchStories = stories.filter((s) => s.kind === "life" && ids.has(s.person));

  const pics = [];
  const seen = new Set();
  for (const p of mem) for (const ph of p.photos || []) if (!seen.has(ph.filename)) { seen.add(ph.filename); pics.push({ ph, p }); }

  const sections = page.sections.map((sec) => '<section class="branch-section"><h2>' + escapeHtml(sec.heading) + "</h2>" +
    sec.paragraphs.map((t) => "<p>" + escapeHtml(t) + "</p>").join("") +
    '<ul class="mini-people">' + sec.people.map(miniPerson).join("") + "</ul></section>").join("");

  const moveList = moves.length ? '<ul class="mini-tl">' + moves.map((m) => '<li><span class="y">' + escapeHtml(m.date_label) + "</span>" +
    (m.people || []).map((id) => db.byId.get(id)).filter((p) => p && !p.living).map((p) => '<a href="' + personHref(p.id) + '">' + escapeHtml(p.name) + "</a>").join(" and ") +
    " " + escapeHtml(m.text || "") + (m.place ? " (" + escapeHtml(m.place) + ")" : "") + badge(m.confidence) + "</li>").join("") + "</ul>" : "<p>No moves are recorded for this branch.</p>";

  const everyone = mem.slice().sort((a, b) => sortKey(a) - sortKey(b) || a.name.localeCompare(b.name));

  content.innerHTML = '<p class="kicker">Family branch</p>' + tabs(branch) +
    '<div class="branch-hero">' + (pic ? portraitHtml(pic, start, { size: "lg" }) : "") +
    "<div><h1>" + escapeHtml(page.title) + "</h1><p>" + escapeHtml(page.summary) + "</p></div></div>" +
    '<ul class="branch-stats"><li>' + mem.length + " people</li>" + (span ? "<li>Dated events " + span + "</li>" : "") + "<li>" + placeRows.length + " places</li><li>" + pics.length + " pictures</li>" +
    "<li>Families: " + escapeHtml(page.families.join(" · ")) + "</li></ul>" +
    '<p class="page-actions"><a href="index.html#' + encodeURIComponent(page.start) + '">Explore this branch step by step ›</a> · <a href="timeline.html">Timeline</a> · <a href="map.html">Map</a></p>' +
    sections +
    '<section class="branch-section"><h2>Moves, arrivals and journeys</h2>' + moveList + "</section>" +
    '<div class="branch-section branch-cols">' +
      '<div class="branch-box"><h2>Places in this branch</h2><ul>' + placeRows.slice(0, 10).map(({ pl, n }) => '<li><a href="map.html#place=' + encodeURIComponent(pl.id) + '">' + escapeHtml(pl.name) + "</a> · " + n + (n === 1 ? " person" : " people") + "</li>").join("") + "</ul>" +
      (placeRows.length > 10 ? '<p class="section-hint"><a href="map.html">See all places on the map</a></p>' : "") + "</div>" +
      '<div class="branch-box"><h2>Open questions</h2><ul>' + page.open_questions.map((q) => "<li>" + escapeHtml(q) + "</li>").join("") + "</ul></div>" +
    "</div>" +
    (branchStories.length ? '<section class="branch-section"><h2>Life stories from this branch</h2><ul class="mini-people">' + branchStories.map((s) => '<li><a class="no-pic" href="stories.html#' + encodeURIComponent(s.id) + '">' + escapeHtml(db.byId.get(s.person).name) + "</a></li>").join("") + "</ul></section>" : "") +
    (pics.length ? '<section class="branch-section"><h2>Pictures from this branch</h2><div class="gal-grid">' + pics.map(({ ph, p }) =>
      '<figure class="gal-item"><button type="button" data-photo="' + escapeHtml(ph.filename) + '"><img src="' + escapeHtml(photoSrc(ph.filename)) + '" alt="' + escapeHtml(ph.caption || "Saved picture") + '" loading="lazy"></button><figcaption>' + escapeHtml(p.name) + "</figcaption></figure>").join("") + '</div><p class="section-hint"><a href="gallery.html">See all pictures</a></p></section>' : "") +
    '<section class="branch-section"><details class="everyone"><summary>Everyone in this branch (' + mem.length + "), oldest first</summary><ul class=\"mini-people\">" + everyone.map((p) => miniPerson(p.id)).join("") + "</ul></details></section>" +
    '<p class="site-foot">These overviews are written only from the facts on this site. Where a link is tree-reported or a guess, the text says so. Living relatives are not included.</p>';
}

function route() {
  const b = (new URLSearchParams(location.search).get("b") || "").toLowerCase();
  const branch = BRANCH_ORDER.find((x) => x.toLowerCase() === b);
  if (branch) renderBranch(branch); else renderIndex();
  window.scrollTo(0, 0);
}

const dialog = document.querySelector("#lightbox");
content.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-photo], [data-portrait-file]");
  if (!btn || !dialog) return;
  const file = btn.dataset.photo || btn.dataset.portraitFile;
  let photo = null;
  for (const p of db.named) for (const ph of p.photos || []) if (ph.filename === file) photo = ph;
  document.querySelector("#lightbox-img").src = photoSrc(file);
  document.querySelector("#lightbox-img").alt = photo?.caption || "";
  document.querySelector("#lightbox-caption").textContent = photo?.caption || "";
  const src = document.querySelector("#lightbox-source");
  const url = safeHttpUrl(photo?.source_url);
  src.hidden = !url;
  if (url) { src.href = url; src.textContent = isFamilySearchUrl(url) ? "Original at FamilySearch (free account needed to view)" : "Original source"; }
  dialog.showModal();
});
document.querySelector("#lightbox-close")?.addEventListener("click", () => dialog.close());

Promise.all([loadDatabase(), loadJson("learn"), loadJson("timeline").catch(() => null), loadJson("places").catch(() => null), loadPortraits()])
  .then(([database, l, t, pl, pics]) => {
    db = database; learn = l; timeline = t; places = pl; portraits = pics; stories = db.stories || [];
    route();
    window.addEventListener("popstate", route);
  })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
