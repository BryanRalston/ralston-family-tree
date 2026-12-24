import { loadDatabase } from "./data.js";
import { escapeHtml, personHref, confidenceClass } from "./format.js";

const content = document.querySelector("#content");
const BRANCHES = ["Ralston", "Barrett", "Gusack", "Schaefer"];
const KIND_LABEL = { birth: "Born", marriage: "Married", death: "Died", burial: "Buried" };
const PROJ = { lon0: -100, lon1: 26, lat0: 23, lat1: 61, w: 1200 };
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
PROJ.h = (merc(PROJ.lat1) - merc(PROJ.lat0)) * (PROJ.w / (PROJ.lon1 - PROJ.lon0)) * (180 / Math.PI);

function project(lon, lat) {
  const x = ((lon - PROJ.lon0) / (PROJ.lon1 - PROJ.lon0)) * PROJ.w;
  const y = (merc(PROJ.lat1) - merc(lat)) * ((PROJ.w / (PROJ.lon1 - PROJ.lon0)) * (180 / Math.PI));
  return { x, y };
}

let db = null;
let places = [];
let branch = "all";
const view = { scale: 1, x: 0, y: 0, fit: 1 };
let activeId = null;
let clusters = [];

async function loadPlaces() {
  const response = await fetch(new URL("../data/places.json", import.meta.url));
  if (!response.ok) throw new Error("Could not load places.json (" + response.status + ").");
  const places = (await response.json()).places || [];
  try {
    const tl = await (await fetch(new URL("../data/timeline.json", import.meta.url))).json();
    for (const e of tl.entries || []) for (const id of e.people) {
      if (!timelineBranches.has(id)) timelineBranches.set(id, []);
      for (const b of e.branches || []) if (!timelineBranches.get(id).includes(b)) timelineBranches.get(id).push(b);
    }
  } catch { /* fall back to place branches */ }
  return places;
}

function personBranches(id) {
  const out = new Set();
  for (const p of places) for (const e of p.events) if (e.person === id) for (const b of p.branches || []) out.add(b);
  const fromTimeline = timelineBranches.get(id);
  return fromTimeline ? fromTimeline : [...out];
}
const timelineBranches = new Map();

function shownPlaces() {
  return places
    .map((p) => ({ ...p, events: p.events.filter((e) => {
      const person = db.byId.get(e.person);
      if (!person || person.living) return false;
      return branch === "all" || personBranches(e.person).includes(branch);
    }) }))
    .filter((p) => p.events.length);
}

function personLink(id) {
  const person = db.byId.get(id);
  if (!person || person.living) return "";
  return '<a href="' + personHref(id) + '">' + escapeHtml(person.name) + "</a>";
}

function render() {
  const filters = ['<button type="button" class="chip-btn" data-branch="all" aria-pressed="true">All branches</button>']
    .concat(BRANCHES.map((b) => '<button type="button" class="chip-btn" data-branch="' + b + '" aria-pressed="false">' + b + "</button>")).join("");
  content.innerHTML = '<p class="kicker">Where the family lived</p>' +
    "<h1>Map of places</h1>" +
    "<p>Each pin marks a place where someone in the family was born, married, died or was buried. Tap a pin to see who. Drag to move the map, and use + and − to zoom.</p>" +
    '<div class="map-filters" role="group" aria-label="Show a branch">' + filters + "</div>" +
    '<div class="map-box" id="map-box"><div class="map-stage" id="map-stage">' +
    '<img class="basemap" src="img/basemap.svg" alt="" draggable="false">' +
    '<div class="map-pins" id="map-pins"></div></div>' +
    '<div class="map-zoom"><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" class="wide" data-zoom="fit">Fit</button></div></div>' +
    '<p class="map-hint" id="map-hint"></p>' +
    '<p class="map-legend"><span><span class="dot"></span>Place known to a town or cemetery</span><span><span class="dot approx"></span>Approximate (only a county, state or country is known, or the spot is placed nearby)</span></p>' +
    '<div class="map-detail" id="map-detail"><p>Tap a pin on the map, or a place in the list below.</p></div>' +
    '<h2>All places</h2><ul class="place-list" id="place-list"></ul>' +
    '<p class="site-foot">Places come from the family record on this site. Map outline: Natural Earth (public domain), saved with the site, so no outside map service is used. Living relatives are not included.</p>';
  fitView();
  drawPins();
  bindMap();
  openFromHash();
}

// v4: links such as map.html#place=alexandria open that place.
function openFromHash() {
  const m = /^#place=(.+)$/.exec(location.hash || "");
  if (!m) return;
  const id = decodeURIComponent(m[1]);
  if (!places.some((p) => p.id === id)) return;
  showPlace(id);
  document.querySelector("#map-detail").scrollIntoView({ block: "nearest" });
}

function box() { return document.querySelector("#map-box"); }

function fitView() {
  const b = box();
  const stage = document.querySelector("#map-stage");
  stage.style.width = PROJ.w + "px";
  stage.style.height = PROJ.h + "px";
  view.fit = Math.min(b.clientWidth / PROJ.w, b.clientHeight / PROJ.h);
  view.scale = 1;
  const list = db ? shownPlaces() : [];
  if (list.length) {
    const pts = list.map((p) => project(p.lon, p.lat));
    const pad = 20;
    const minX = Math.min(...pts.map((p) => p.x)) - pad, maxX = Math.max(...pts.map((p) => p.x)) + pad;
    const minY = Math.min(...pts.map((p) => p.y)) - pad, maxY = Math.max(...pts.map((p) => p.y)) + pad;
    const margin = 34; // room for the pin circles themselves
    const k = Math.min((b.clientWidth - margin * 2) / ((maxX - minX) * view.fit), (b.clientHeight - margin * 2) / ((maxY - minY) * view.fit));
    view.scale = Math.min(14, Math.max(0.5, k));
    const s = view.fit * view.scale;
    view.x = b.clientWidth / 2 - ((minX + maxX) / 2) * s;
    view.y = b.clientHeight / 2 - ((minY + maxY) / 2) * s;
  } else {
    view.x = (b.clientWidth - PROJ.w * view.fit) / 2;
    view.y = (b.clientHeight - PROJ.h * view.fit) / 2;
  }
  applyTransform();
  drawPins();
}

function applyTransform() {
  const s = view.fit * view.scale;
  document.querySelector("#map-stage").style.transform = "translate(" + view.x + "px," + view.y + "px) scale(" + s + ")";
}

function applyView() {
  applyTransform();
  drawPins();
}

function drawPins() {
  const pins = document.querySelector("#map-pins");
  if (!pins) return;
  const list = shownPlaces();
  const s = view.fit * view.scale;
  // Group places whose pins would overlap on screen at the current zoom.
  const items = list.map((p) => ({ p, pt: project(p.lon, p.lat) }));
  clusters = [];
  for (const item of items) {
    const hit = clusters.find((c) => Math.hypot((c.pt.x - item.pt.x) * s, (c.pt.y - item.pt.y) * s) < 30);
    if (hit) {
      hit.places.push(item.p);
      const n = hit.places.length;
      hit.pt = { x: (hit.pt.x * (n - 1) + item.pt.x) / n, y: (hit.pt.y * (n - 1) + item.pt.y) / n };
    } else {
      clusters.push({ pt: { ...item.pt }, places: [item.p] });
    }
  }
  pins.innerHTML = clusters.map((c, i) => {
    const people = new Set(c.places.flatMap((p) => p.events.map((e) => e.person))).size;
    const approx = c.places.every((p) => p.approx);
    const active = c.places.some((p) => p.id === activeId) || activeId === "cluster-" + i;
    const label = c.places.length === 1 ? c.places[0].name : c.places.length + " places: " + c.places.map((p) => p.name).join("; ");
    return '<button type="button" class="map-pin' + (approx ? " approx" : "") + (c.places.length > 1 ? " is-cluster" : "") + (active ? " is-active" : "") +
      '" data-cluster="' + i + '" style="left:' + c.pt.x.toFixed(1) + "px;top:" + c.pt.y.toFixed(1) + "px;transform:scale(" + (1 / s).toFixed(4) + ')" aria-label="' +
      escapeHtml(label + ", " + people + (people === 1 ? " person" : " people")) + '"><span class="pin-count">' + people + "</span></button>";
  }).join("");
  document.querySelector("#map-hint").textContent = list.length + " places shown. The number on a pin is how many people are linked to that place.";
  document.querySelector("#place-list").innerHTML = list.map((p) =>
    '<li><button type="button" data-place="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + "</button>" + (p.approx ? ' <span class="ev-kind">approximate</span>' : "") + "</li>").join("");
}

function listCluster(index, c) {
  activeId = "cluster-" + index;
  for (const pin of document.querySelectorAll(".map-pin")) pin.classList.toggle("is-active", pin.dataset.cluster === String(index));
  document.querySelector("#map-detail").innerHTML = "<h2>" + c.places.length + " places close together</h2><ul>" +
    c.places.map((p) => '<li><button type="button" class="linklike" data-place="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + "</button></li>").join("") + "</ul>";
  document.querySelector("#map-detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showCluster(index) {
  const c = clusters[index];
  if (!c) return;
  if (c.places.length === 1) { showPlace(c.places[0].id); return; }
  const members = c.places.slice();
  const stillTogether = () => clusters.some((x) => x.places.length > 1 && members.every((m) => x.places.some((q) => q.id === m.id)));
  // Zoom in step by step until these places separate, up to the closest zoom.
  while (view.scale < 14 && stillTogether()) {
    const s = view.fit * view.scale;
    zoomBy(1.8, c.pt.x * s + view.x, c.pt.y * s + view.y);
  }
  if (stillTogether()) { listCluster(index, c); return; }
  activeId = null;
  document.querySelector("#map-detail").innerHTML = "<p>" + members.length + " places here, now shown separately. Tap a pin to see who.</p>";
}

function showPlace(id) {
  const p = shownPlaces().find((x) => x.id === id);
  if (!p) return;
  activeId = id;
  for (const pin of document.querySelectorAll(".map-pin")) {
    const c = clusters[Number(pin.dataset.cluster)];
    pin.classList.toggle("is-active", Boolean(c && c.places.length === 1 && c.places[0].id === id));
  }
  const order = { birth: 0, marriage: 1, death: 2, burial: 3 };
  const items = p.events.slice().sort((a, b) => order[a.kind] - order[b.kind]).map((e) => {
    const link = personLink(e.person);
    if (!link) return "";
    const badge = e.confidence ? ' <span class="badge ' + confidenceClass(e.confidence) + '">' + escapeHtml(e.confidence) + "</span>" : "";
    return '<li><span class="ev-kind">' + KIND_LABEL[e.kind] + "</span>" + link + (e.text && e.kind !== "burial" ? " · " + escapeHtml(e.text) : "") + badge + "</li>";
  }).join("");
  const detail = document.querySelector("#map-detail");
  detail.innerHTML = "<h2>" + escapeHtml(p.name) + "</h2>" +
    (p.approx ? '<p class="map-hint">Approximate pin. ' + escapeHtml(p.approx_note || "") + "</p>" : "") +
    "<ul>" + items + "</ul>";
}

function zoomBy(factor, cx, cy) {
  const b = box();
  cx = cx ?? b.clientWidth / 2;
  cy = cy ?? b.clientHeight / 2;
  const next = Math.min(14, Math.max(0.5, view.scale * factor));
  const k = next / view.scale;
  view.x = cx - (cx - view.x) * k;
  view.y = cy - (cy - view.y) * k;
  view.scale = next;
  applyView();
}

function bindMap() {
  const b = box();
  const pointers = new Map();
  let lastDist = 0;
  let moved = false;
  let downPin = null;
  b.addEventListener("pointerdown", (e) => {
    // Remember the pin under the finger. Pointer capture below sends the later
    // click to the map box, so the click event alone cannot tell which pin was tapped.
    const hit = e.target.closest("[data-cluster]");
    downPin = hit && pointers.size === 0 ? Number(hit.dataset.cluster) : null;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
  });
  b.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) {
        moved = true;
        if (!b.hasPointerCapture(e.pointerId)) b.setPointerCapture(e.pointerId);
      }
      view.x += dx; view.y += dy;
      applyView();
    } else if (pointers.size === 2) {
      const [a, c] = [...pointers.values()];
      const dist = Math.hypot(a.x - c.x, a.y - c.y);
      const rect = b.getBoundingClientRect();
      if (lastDist) zoomBy(dist / lastDist, (a.x + c.x) / 2 - rect.left, (a.y + c.y) / 2 - rect.top);
      lastDist = dist;
      moved = true;
    }
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastDist = 0;
    if (e.type === "pointerup" && !moved && downPin !== null && pointers.size === 0) {
      showCluster(downPin);
    }
    if (pointers.size === 0) downPin = null;
  };
  b.addEventListener("pointerup", end);
  b.addEventListener("pointercancel", end);
  b.addEventListener("wheel", (e) => { e.preventDefault(); const r = b.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  b.addEventListener("click", (e) => {
    const z = e.target.closest("[data-zoom]");
    if (z) {
      if (z.dataset.zoom === "in") zoomBy(1.6);
      else if (z.dataset.zoom === "out") zoomBy(1 / 1.6);
      else fitView();
      return;
    }
    // Pin taps are handled on pointerup (see above).
  });
  content.addEventListener("click", (e) => {
    const f = e.target.closest("[data-branch]");
    if (f) {
      branch = f.dataset.branch;
      activeId = null;
      for (const x of content.querySelectorAll("[data-branch]")) x.setAttribute("aria-pressed", String(x.dataset.branch === branch));
      fitView();
      drawPins();
      document.querySelector("#map-detail").innerHTML = "<p>Tap a pin on the map, or a place in the list below.</p>";
      return;
    }
    const li = e.target.closest("[data-place]");
    if (li && !li.classList.contains("map-pin")) {
      showPlace(li.dataset.place);
      if (li.closest("#map-detail")) return;
      document.querySelector("#map-detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
  window.addEventListener("resize", () => fitView());
}

window.addEventListener("hashchange", () => { if (places.length) openFromHash(); });

Promise.all([loadDatabase(), loadPlaces()])
  .then(([database, data]) => { db = database; places = data; render(); })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
