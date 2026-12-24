import { loadDatabase } from "./data.js";
import { escapeHtml, personHref, confidenceClass } from "./format.js";

const content = document.querySelector("#content");
const BRANCHES = ["Ralston", "Barrett", "Gusack", "Schaefer"];
const KIND_LABEL = { birth: "Birth", death: "Death", marriage: "Marriage", move: "Move" };
const KIND_ICON = { birth: "★", death: "✝", marriage: "♥", move: "➜" };

let db = null;
let timeline = null;
let branch = "all";
const kinds = new Set(["birth", "death", "marriage", "move"]);

async function loadTimeline() {
  const response = await fetch(new URL("../data/timeline.json", import.meta.url));
  if (!response.ok) throw new Error("Could not load timeline.json (" + response.status + ").");
  return response.json();
}

function personLink(id) {
  const person = db.byId.get(id);
  if (!person || person.living) return "";
  return '<a href="' + personHref(id) + '">' + escapeHtml(person.name) + "</a>";
}

function joinNames(ids) {
  const links = ids.map(personLink).filter(Boolean);
  if (links.length <= 1) return links.join("");
  if (links.length === 2) return links[0] + " and " + links[1];
  return links.slice(0, -1).join(", ") + " and " + links[links.length - 1];
}

function entryText(e) {
  const who = joinNames(e.people);
  if (!who) return "";
  const place = e.place ? " in " + escapeHtml(e.place) : "";
  if (e.kind === "birth") return who + " was born" + place;
  if (e.kind === "death") return who + " died" + place;
  if (e.kind === "marriage") {
    const verb = e.people.length > 1 ? " were married" : " was married";
    const extra = e.text && !/^married/.test(e.text) ? " <span class=\"tl-note\">(" + escapeHtml(e.text) + ")</span>" : "";
    return who + verb + place + extra;
  }
  return who + " " + escapeHtml(e.text || "") + (e.place && !(e.text || "").includes(e.place.split(",")[0]) ? " (" + escapeHtml(e.place) + ")" : "");
}

function badge(conf) {
  if (!conf) return "";
  return '<span class="badge ' + confidenceClass(conf) + '">' + escapeHtml(conf) + "</span>";
}

function visible(e) {
  if (!kinds.has(e.kind)) return false;
  if (branch !== "all" && !(e.branches || []).includes(branch)) return false;
  return true;
}

function renderList() {
  const items = [];
  const rows = timeline.entries.filter(visible).map((e) => ({ year: e.year, month: e.month || 0, day: e.day || 0, e }));
  const worlds = timeline.world.map((w) => ({ year: w.year, month: 0, day: 0, w }));
  const all = rows.concat(worlds).sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || (a.w ? -1 : 1));
  let decade = null;
  let count = 0;
  for (const row of all) {
    const d = Math.floor(row.year / 10) * 10;
    if (row.w) {
      // History markers follow the branch filter only by staying visible for everyone.
      if (decade === null) { decade = d; items.push('<li class="tl-decade">' + d + "s</li>"); }
      items.push('<li class="tl-world"><strong>' + row.w.year + "</strong>" + escapeHtml(row.w.text) + "</li>");
      continue;
    }
    const text = entryText(row.e);
    if (!text) continue;
    if (d !== decade) { decade = d; items.push('<li class="tl-decade">' + d + "s</li>"); }
    count += 1;
    const e = row.e;
    const branchText = (e.branches || []).length ? (e.branches || []).join(" & ") + " branch" + ((e.branches || []).length > 1 ? "es" : "") : "";
    items.push('<li class="tl-item k-' + e.kind + '">' +
      '<div class="tl-date"><span class="kind-icon" aria-hidden="true">' + KIND_ICON[e.kind] + "</span> " + escapeHtml(e.date_label) + " · " + KIND_LABEL[e.kind] + "</div>" +
      '<p class="tl-text">' + text + "</p>" +
      '<div class="tl-meta">' + badge(e.confidence) + (branchText ? "<span>" + escapeHtml(branchText) + "</span>" : "") + "</div>" +
      (e.note ? '<details class="tl-note-box"><summary>Note</summary><p>' + escapeHtml(e.note) + "</p></details>" : "") +
      "</li>");
  }
  document.querySelector("#tl-list").innerHTML = items.join("");
  document.querySelector("#tl-count").textContent = count + " family events shown. Living relatives are not included.";
}

function render() {
  const branchButtons = ['<button type="button" class="chip-btn" data-branch="all" aria-pressed="' + (branch === "all") + '">All branches</button>']
    .concat(BRANCHES.map((b) => '<button type="button" class="chip-btn" data-branch="' + b + '" aria-pressed="' + (branch === b) + '">' + b + "</button>")).join("");
  const kindButtons = ["birth", "marriage", "move", "death"].map((k) =>
    '<button type="button" class="chip-btn kind" data-kind="' + k + '" aria-pressed="' + kinds.has(k) + '"><span aria-hidden="true">' + KIND_ICON[k] + "</span> " + KIND_LABEL[k] + "s</button>").join("");
  content.innerHTML = '<p class="kicker">Through the years</p>' +
    "<h1>Family timeline</h1>" +
    "<p>Births, marriages, moves and deaths in the order they happened. Tap a name to open that person’s page. The shaded lines are moments from world history, to give a sense of the times.</p>" +
    '<div class="tl-controls" role="group" aria-label="Show a branch">' + branchButtons + "</div>" +
    '<div class="tl-controls" role="group" aria-label="Show kinds of events">' + kindButtons + "</div>" +
    '<p class="tl-count" id="tl-count"></p>' +
    '<ol class="tl" id="tl-list"></ol>' +
    '<p class="site-foot">Every date comes from the family record on this site. Where records disagree, the notes on each person’s page keep both versions. <a href="sources.html#badges">How to read the badges</a>.</p>';
  renderList();
}

content.addEventListener("click", (event) => {
  const b = event.target.closest("[data-branch]");
  if (b) {
    branch = b.dataset.branch;
    for (const x of content.querySelectorAll("[data-branch]")) x.setAttribute("aria-pressed", String(x.dataset.branch === branch));
    renderList();
    return;
  }
  const k = event.target.closest("[data-kind]");
  if (k) {
    const kind = k.dataset.kind;
    if (kinds.has(kind)) kinds.delete(kind); else kinds.add(kind);
    k.setAttribute("aria-pressed", String(kinds.has(kind)));
    renderList();
  }
});

Promise.all([loadDatabase(), loadTimeline()])
  .then(([database, data]) => { db = database; timeline = data; render(); })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
