// Richer person pages (v4 preview): at a glance, family cards, this person's timeline and places,
// branch links, life story link, and relationship words explained.
import { escapeHtml, personHref, lifespan, formatEventDate, confidenceClass, photoSrc, livingLabel } from "./format.js";
import { loadJson, siblingsOf, parentsOf, childrenOf, spousesOf, relationship, nameOf, BRANCH_ORDER, bloodTerm, ancestorsOf } from "./family.js";
import { portraitFor, portraitHtml } from "./portraits.js";

export async function loadPersonExtras() {
  const safe = (p) => p.catch(() => null);
  const [learn, timeline, places] = await Promise.all([safe(loadJson("learn")), safe(loadJson("timeline")), safe(loadJson("places"))]);
  return { learn, timeline, places };
}

function badge(conf) {
  if (!conf) return "";
  return ' <span class="badge ' + confidenceClass(conf) + '">' + escapeHtml(conf) + "</span>";
}

export function branchesOf(learn, id) {
  const list = learn?.branches?.[id] || [];
  return BRANCH_ORDER.filter((b) => list.includes(b));
}

export function branchSlug(name) { return name.toLowerCase(); }

// Confidence of a birth or death, taken from the timeline entry built from the same date.
function eventConfidence(timeline, id, kind) {
  const e = (timeline?.entries || []).find((x) => x.kind === kind && (x.people || []).includes(id));
  return e ? e.confidence : null;
}

function datePlace(ev) {
  if (!ev) return "";
  const parts = [];
  const d = formatEventDate(ev);
  if (d) parts.push(d === "About" ? "About (year uncertain)" : d);
  if (ev.place) parts.push(ev.place);
  if (!parts.length && ev.note) return "";
  return parts.join(" · ");
}

export function atAGlance(person, db, extras) {
  const rows = [];
  const { timeline, places, learn } = extras;
  const b = datePlace(person.birth);
  rows.push({ label: "Born", value: b || "Not recorded", conf: b ? eventConfidence(timeline, person.id, "birth") : null, note: person.birth?.note });
  const marriages = (timeline?.entries || []).filter((e) => e.kind === "marriage" && (e.people || []).includes(person.id));
  for (const m of marriages) {
    const others = (m.people || []).filter((x) => x !== person.id).map((x) => db.byId.get(x)).filter((p) => p && !p.living);
    const who = others.length ? "to " + others.map((p) => p.name).join(" and ") : "";
    const text = [m.date_label, who, m.place ? "in " + m.place : ""].filter(Boolean).join(" ");
    rows.push({ label: "Married", value: text, conf: m.confidence, note: m.note });
  }
  if (!marriages.length && (person.spouses || []).length) {
    const sp = spousesOf(db, person.id).map((id) => db.byId.get(id)).filter((p) => p && !p.living);
    if (sp.length) rows.push({ label: "Married", value: "To " + sp.map((p) => p.name).join(" and ") + "; the marriage date is not recorded here", conf: null });
  }
  const moves = (timeline?.entries || []).filter((e) => e.kind === "move" && (e.people || []).includes(person.id));
  const d = datePlace(person.death);
  rows.push({ label: "Died", value: d || (person.death?.note ? "See note" : "Not recorded"), conf: d ? eventConfidence(timeline, person.id, "death") : null, note: person.death?.note });
  for (const pl of places?.places || []) {
    for (const e of pl.events || []) {
      if (e.kind === "burial" && e.person === person.id) {
        rows.push({ label: "Buried", value: pl.name + (e.text && e.text !== "Buried here" ? " (" + e.text.toLowerCase() + ")" : ""), conf: e.confidence, place: pl.id });
      }
    }
  }
  for (const x of learn?.extras?.[person.id] || []) {
    rows.push({ label: x.label, value: x.text, conf: x.confidence });
  }
  for (const m of moves) {
    if (m.text && /immigra|arriv|naturaliz|came from/i.test(m.text) && !rows.some((r) => r.label === "Immigration" || r.label === "Came from")) {
      rows.push({ label: /immigra|arriv|naturaliz/i.test(m.text) ? "Immigration" : "Came from", value: (m.date_label ? m.date_label + ": " : "") + m.text + (m.place ? " (" + m.place + ")" : ""), conf: m.confidence });
    } else if (m.text && !/immigra|arriv|naturaliz|came from/i.test(m.text)) {
      rows.push({ label: "Moved", value: (m.date_label ? m.date_label + ": " : "") + m.text + (m.place ? " (" + m.place + ")" : ""), conf: m.confidence });
    }
  }
  const body = rows.map((r) => {
    const note = r.note ? '<details class="glance-note"><summary>Note</summary><p>' + escapeHtml(r.note) + "</p></details>" : "";
    const val = r.place ? '<a href="map.html#place=' + encodeURIComponent(r.place) + '">' + escapeHtml(r.value) + "</a>" : escapeHtml(r.value);
    return '<div class="glance-row"><dt>' + escapeHtml(r.label) + "</dt><dd>" + val + badge(r.conf) + note + "</dd></div>";
  }).join("");
  return '<section class="glance" id="glance"><h2>At a glance</h2><dl class="glance-list">' + body + "</dl></section>";
}

function card(person, portraits, role) {
  if (person.living) {
    const label = livingLabel(person);
    return '<li class="fam-card is-living' + (person.shown_name ? ' is-named-living' : '') + '"><span class="fam-role">' + escapeHtml(person.shown_name ? '' : (role || "")) + '</span><span class="living-pill">' + escapeHtml(label) + '</span></li>';
  }
  const pic = portraitFor(portraits, person);
  const years = lifespan(person);
  return '<li class="fam-card"><a href="' + personHref(person.id) + '">' +
    (role ? '<span class="fam-role">' + escapeHtml(role) + "</span>" : "") +
    '<span class="fam-pic">' + (pic ? portraitHtml(pic, person, { size: "sm", clickable: false }) : '<span class="fam-initial" aria-hidden="true">' + escapeHtml((person.name || "?").trim()[0] || "?") + "</span>") + "</span>" +
    '<span class="fam-name">' + escapeHtml(person.name) + "</span>" +
    (years ? '<span class="fam-years">' + escapeHtml(years) + "</span>" : "") +
    "</a></li>";
}

function parentRole(p) { return p.sex === "M" ? "Father" : p.sex === "F" ? "Mother" : "Parent"; }
function spouseRole(p) { return p.sex === "M" ? "Husband" : p.sex === "F" ? "Wife" : "Spouse"; }
function childRole(p) { return p.sex === "M" ? "Son" : p.sex === "F" ? "Daughter" : "Child"; }
function sibRole(p) { return p.sex === "M" ? "Brother" : p.sex === "F" ? "Sister" : "Sibling"; }

function byBirth(a, b) {
  const x = a.birth?.date || "9999", y = b.birth?.date || "9999";
  if (x !== y) return x < y ? -1 : 1;
  return (a.name || "").localeCompare(b.name || "", "en");
}

export function familyCards(person, db, portraits) {
  const groups = [
    ["Parents", parentsOf(db, person.id).map((id) => db.byId.get(id)), parentRole],
    ["Husband or wife", spousesOf(db, person.id).map((id) => db.byId.get(id)), spouseRole],
    ["Brothers and sisters", siblingsOf(db, person).slice().sort(byBirth), sibRole],
    ["Children", childrenOf(db, person.id).map((id) => db.byId.get(id)).sort(byBirth), childRole],
  ];
  const any = groups.some(([, list]) => list.length);
  if (!any) return '<section id="family"><h2>Family</h2><p class="empty">No parents, spouses, brothers, sisters or children are linked in this compilation.</p></section>';
  const anyLiving = groups.some(([, list]) => list.some((p) => p.living));
  const html = groups.filter(([, list]) => list.length).map(([title, list, role]) =>
    '<div class="fam-group"><h3>' + title + '</h3><ul class="fam-cards">' + list.map((p) => card(p, portraits, p.living ? "" : role(p))).join("") + "</ul></div>").join("");
  return '<section id="family"><h2>Family</h2><p class="section-hint">Tap a person to open their page.</p>' + html +
    (anyLiving ? '<p class="privacy-note">People marked Living are in the tree so a generation is not dropped. Their details are not published; for a few living relatives only the name is shown.</p>' : "") + "</section>";
}

const KIND_ICON = { birth: "★", death: "✝", marriage: "♥", move: "➜", burial: "⚱" };

export function personTimeline(person, db, extras) {
  const entries = (extras.timeline?.entries || []).filter((e) => (e.people || []).includes(person.id));
  const rows = entries.map((e) => ({ year: e.year, month: e.month || 0, day: e.day || 0, e }));
  if (person.death?.date) {
    const y = Number(String(person.death.date).slice(0, 4));
    for (const w of extras.timeline?.world || []) {
      if (person.birth?.date && w.year >= Number(String(person.birth.date).slice(0, 4)) && w.year <= y) rows.push({ year: w.year, month: 0, day: 0, w });
    }
  }
  if (!entries.length) return "";
  rows.sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || (a.w ? -1 : 1));
  const items = rows.map((r) => {
    if (r.w) return '<li class="ptl-item ptl-world"><span class="ptl-year">' + r.w.year + "</span> " + escapeHtml(r.w.text) + "</li>";
    const e = r.e;
    let text = "";
    const place = e.place ? " in " + e.place : "";
    if (e.kind === "birth") text = "Born" + escapeHtml(place);
    else if (e.kind === "death") text = "Died" + escapeHtml(place);
    else if (e.kind === "marriage") {
      const others = (e.people || []).filter((x) => x !== person.id).map((x) => db.byId.get(x)).filter((p) => p && !p.living);
      text = "Married" + (others.length ? " " + others.map((p) => '<a href="' + personHref(p.id) + '">' + escapeHtml(p.name) + "</a>").join(" and ") : "") + escapeHtml(place);
    } else text = escapeHtml(e.text || "") + (e.place ? " (" + escapeHtml(e.place) + ")" : "");
    return '<li class="ptl-item k-' + e.kind + '"><span class="ptl-year"><span aria-hidden="true">' + KIND_ICON[e.kind] + "</span> " + escapeHtml(e.date_label) + '</span><span class="ptl-text">' + text + badge(e.confidence) + "</span></li>";
  }).join("");
  return '<section id="life-timeline"><h2>Their timeline</h2><ol class="ptl">' + items + '</ol><p class="section-hint"><a href="timeline.html">See the whole family timeline</a></p></section>';
}

export function personPlaces(person, extras) {
  const list = [];
  for (const pl of extras.places?.places || []) {
    const evs = (pl.events || []).filter((e) => e.person === person.id);
    if (evs.length) list.push({ pl, evs });
  }
  if (!list.length) return "";
  const label = { birth: "Born", marriage: "Married", death: "Died", burial: "Buried" };
  const items = list.map(({ pl, evs }) => '<li><a class="place-chip" href="map.html#place=' + encodeURIComponent(pl.id) + '">📍 ' + escapeHtml(pl.name) + "</a> <span class=\"place-kinds\">" +
    [...new Set(evs.map((e) => label[e.kind] || e.kind))].join(", ") + (pl.approx ? ' <span class="ev-kind">approximate</span>' : "") + "</span></li>").join("");
  return '<section id="places"><h2>Their places</h2><ul class="place-chips">' + items + '</ul><p class="section-hint"><a href="map.html">See the map of all places</a></p></section>';
}

export function branchLinks(person, extras) {
  const bs = branchesOf(extras.learn, person.id);
  if (!bs.length) return "";
  return '<p class="branch-links">Branch: ' + bs.map((b) => '<a href="branches.html?b=' + branchSlug(b) + '">The ' + escapeHtml(b) + " branch</a>").join(" · ") + "</p>";
}

// "How is this person related to the four great-grandparents?"
const GREAT = [
  ["john-j-ralston-sr", "John J. Ralston Sr."],
  ["mary-bernadette-barrett-ralston", "Mary Bernadette “Tinny” Barrett Ralston"],
  ["james-andrew-gusack", "James Andrew Gusack"],
  ["lila-l-schaefer-gusack", "Lila Loretta Schaefer Gusack"],
];

function termButton(term) {
  return '<button type="button" class="term" data-term="' + escapeHtml(term) + '" aria-expanded="false">' + escapeHtml(term) + "</button>";
}

export function relatedToGreats(person, db) {
  const rows = [];
  for (const [gid, label] of GREAT) {
    if (!db.byId.get(gid)) continue;
    if (gid === person.id) { rows.push("<li>This is " + escapeHtml(label) + ", one of the four great-grandparents.</li>"); continue; }
    const r = relationship(db, gid, person.id);
    if (!r) continue;
    if (r.kind === "path") {
      rows.push("<li>Linked to " + escapeHtml(label) + " through the family; see <a href=\"learn.html?a=" + encodeURIComponent(gid) + "&amp;b=" + encodeURIComponent(person.id) + "#related\">how they are related</a>.</li>");
    } else {
      rows.push("<li>" + (r.kind === "inlaw" ? "The " + termButton(r.term) : "The " + termButton(r.term) + " of " + escapeHtml(label)) + "</li>");
    }
  }
  if (!rows.length) return "";
  return '<details class="related-box" id="related"><summary>How is ' + escapeHtml(person.name) + ' related to the four great-grandparents?</summary><ul>' + rows.join("") +
    '</ul><p class="section-hint">Tap an underlined relationship word to see what it means. Relationship words follow the links in this tree; where a link is tree-reported or a guess, the person’s facts say so. <a href="learn.html?b=' + encodeURIComponent(person.id) + '#related">Compare with anyone else</a>.</p></details>';
}

export function jumpNav(sections) {
  return '<nav class="jump" aria-label="On this page">' + sections.map(([id, label]) => '<a href="#' + id + '">' + escapeHtml(label) + "</a>").join("") + "</nav>";
}
