import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan, personHref, livingLabel } from "./format.js";
import { loadPortraits, portraitFor } from "./portraits.js";
import { crossLinkPath, layoutForest, CARD_W, CARD_H } from "./layout.js";

const ANCHORS = [
  ["Ralstons", "samuel-ralston-elder"],
  ["Jefferson", "jefferson-l-ralston"],
  ["Emery & Eileen", "emery-ellsworth-ralston"],
  ["John & Mary", "john-j-ralston-sr"],
  ["John Jr.", "john-joseph-ralston-jr"],
  ["Barrett", "james-barrett"],
  ["McAuliffe", "john-f-mcauliffe"],
  ["Emerson", "shadrach-emerson"],
  ["Gusack", "michael-guszak"],
  ["Schaefer", "michael-schaefer-sr"],
  ["Sagadin", "george-sagadin"],
  ["Haberle", "joseph-a-haberle"],
  ["Tackman", "john-j-tackmann"],
  ["Ashleigh", "ashleigh-ralston"],
];

const SVG_NS = "http://www.w3.org/2000/svg";
const viewport = document.querySelector("#viewport");
const world = document.querySelector("#world");
const edges = document.querySelector("#edges");
const cards = document.querySelector("#cards");
const intro = document.querySelector("#tree-intro");
const chips = document.querySelector("#chips");
const status = document.querySelector("#tree-status");

const view = { x: 40, y: 40, scale: 1 };
let suppressClick = false;
let pinnedId = null;
let layout = null;
let byId = null;
let portraits = { people: {} };

function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}

// Normally the chart cannot be zoomed out past 0.18, but Fit may need a smaller
// scale to show the whole tree; zooming in from there still works.
let minScale = 0.18;
function clampScale(scale) {
  return Math.min(2.2, Math.max(minScale, scale));
}

function zoomAt(clientX, clientY, nextScale) {
  const scale = clampScale(nextScale);
  const worldX = (clientX - view.x) / view.scale;
  const worldY = (clientY - view.y) / view.scale;
  view.scale = scale;
  view.x = clientX - worldX * scale;
  view.y = clientY - worldY * scale;
  applyView();
}

function comfortableScale() {
  const width = viewport.clientWidth || 360;
  return Math.min(1, Math.max(0.85, (width - 32) / (CARD_W * 2.4)));
}

function nudgeOffControls(focusId) {
  const controls = document.querySelector("#zoom-controls");
  if (!controls) return;
  for (let pass = 0; pass < 4; pass += 1) {
    const zone = controls.getBoundingClientRect();
    let dx = 0;
    for (const card of cards.querySelectorAll(".card")) {
      const rect = card.getBoundingClientRect();
      const overlaps = rect.right > zone.left && rect.left < zone.right && rect.bottom > zone.top && rect.top < zone.bottom;
      if (overlaps) dx = Math.min(dx, zone.left - rect.right - 12);
    }
    if (!dx) return;
    if (focusId) {
      const focus = cards.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
      if (focus) {
        const left = focus.getBoundingClientRect().left;
        if (left + dx < 8) dx = Math.min(0, 8 - left);
      }
    }
    if (!dx) return;
    view.x += dx;
    applyView();
  }
}

function centerOn(id, scale = view.scale) {
  const position = layout?.positions[id];
  if (!position) return;
  view.scale = clampScale(scale);
  view.x = viewport.clientWidth / 2 - (position.x + CARD_W / 2) * view.scale;
  view.y = viewport.clientHeight / 2 - (position.y + CARD_H / 2) * view.scale + Math.min(72, viewport.clientHeight * 0.08);
  applyView();
  nudgeOffControls(id);
}

/** Readable opening zoom: cards stay legible, about one couple across on a phone. */
function openingScale() {
  const width = viewport.clientWidth || 360;
  if (width < 720) return Math.min(1, Math.max(0.8, (width - 24) / (CARD_W * 2 + SPOUSE_GAP_VIEW)));
  return 1;
}
const SPOUSE_GAP_VIEW = 48;

/** Top of the chart: the oldest generation, centred across the top row. */
function showTop() {
  if (!layout) return;
  const scale = clampScale(openingScale());
  view.scale = scale;
  const topIds = (layout.topIds && layout.topIds.length ? layout.topIds : [layout.homeId]).filter((id) => layout.positions[id]);
  const left = Math.min(...topIds.map((id) => layout.positions[id].x));
  const right = Math.max(...topIds.map((id) => layout.positions[id].x + CARD_W));
  const top = Math.min(...topIds.map((id) => layout.positions[id].y));
  const mid = (left + right) / 2;
  const span = (right - left) * scale;
  if (span <= viewport.clientWidth - 24) {
    view.x = viewport.clientWidth / 2 - mid * scale;
  } else {
    view.x = 12 - left * scale;
  }
  view.y = 18 - top * scale;
  applyView();
  pinnedId = null;
  paintHot(null);
  const url = new URL(window.location.href);
  if (url.searchParams.has("focus")) {
    url.searchParams.delete("focus");
    history.replaceState(null, "", url);
  }
}

function fitAll() {
  if (!layout) return;
  const scale = Math.min(
    (viewport.clientWidth - 24) / layout.width,
    (viewport.clientHeight - 24) / layout.height,
    1,
  );
  minScale = Math.min(0.18, scale);
  view.scale = clampScale(scale);
  view.x = (viewport.clientWidth - layout.width * view.scale) / 2;
  view.y = (viewport.clientHeight - layout.height * view.scale) / 2;
  applyView();
}

function connectedIds(id) {
  const ids = new Set([id]);
  if (!layout) return ids;
  for (const [a, b] of layout.spousePairs) {
    if (a === id || b === id) {
      ids.add(a);
      ids.add(b);
    }
  }
  for (const link of [...layout.childLinks, ...layout.crossLinks]) {
    if (link.child === id || link.parents.includes(id)) {
      ids.add(link.child);
      for (const parentId of link.parents) ids.add(parentId);
    }
  }
  return ids;
}

function paintHot(id) {
  const ids = id ? connectedIds(id) : new Set();
  for (const card of cards.querySelectorAll("[data-id]")) {
    const on = ids.has(card.dataset.id);
    card.classList.toggle("is-hot", on);
  }
  for (const path of edges.querySelectorAll("path")) {
    const related = (path.dataset.ids || "").split(" ").some((piece) => ids.has(piece));
    path.classList.toggle("is-hot", Boolean(id) && related);
  }
  for (const button of chips.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", button.dataset.focus === id ? "true" : "false");
  }
}

function focusPerson(id, { scale, updateUrl = true } = {}) {
  if (!layout?.positions[id]) return;
  centerOn(id, scale ?? comfortableScale());
  pinnedId = id;
  paintHot(id);
  const card = cards.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (card && !byId.get(id)?.living) card.focus({ preventScroll: true });
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set("focus", id);
    history.replaceState(null, "", url);
  }
}

function showToast(message) {
  let toast = document.querySelector("#toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    viewport.appendChild(toast);
  }
  toast.textContent = message;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.remove(), 2800);
}

function marriagePoint(a, b) {
  const left = layout.positions[a].x <= layout.positions[b].x ? layout.positions[a] : layout.positions[b];
  const right = left === layout.positions[a] ? layout.positions[b] : layout.positions[a];
  return {
    x1: left.x + CARD_W,
    x2: right.x,
    midX: (left.x + CARD_W + right.x) / 2,
    y: left.y + CARD_H / 2,
    bottom: Math.max(layout.positions[a].y, layout.positions[b].y) + CARD_H,
  };
}

function addPath(d, className, ids) {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  path.setAttribute("class", className);
  path.dataset.ids = ids.join(" ");
  edges.appendChild(path);
}

function drawEdges() {
  edges.setAttribute("width", String(layout.width));
  edges.setAttribute("height", String(layout.height));
  for (const [a, b] of layout.spousePairs) {
    if (!layout.positions[a] || !layout.positions[b]) continue;
    const point = marriagePoint(a, b);
    addPath(`M ${point.x1} ${point.y} L ${point.x2} ${point.y}`, "edge-spouse", [a, b]);
  }
  for (const link of layout.childLinks) {
    if (link.parents.some((id) => !layout.positions[id]) || !layout.positions[link.child]) continue;
    const point = marriagePoint(link.parents[0], link.parents[1]);
    const child = layout.positions[link.child];
    const childX = child.x + CARD_W / 2;
    const busY = point.bottom + 28;
    const d = `M ${point.midX} ${point.y} L ${point.midX} ${busY} L ${childX} ${busY} L ${childX} ${child.y}`;
    addPath(d, "edge-child", [...link.parents, link.child]);
  }
  for (const link of layout.crossLinks) {
    if (link.parents.some((id) => !layout.positions[id]) || !layout.positions[link.child]) continue;
    addPath(crossLinkPath(layout, link), "edge-cross", [...link.parents, link.child]);
  }
}

function sexClass(person) {
  if (person.sex === "M") return "sex-m";
  if (person.sex === "F") return "sex-f";
  return "sex-u";
}

function drawCards(people) {
  const ordered = people.slice().sort((a, b) => {
    const pa = layout.positions[a.id];
    const pb = layout.positions[b.id];
    return pa.y - pb.y || pa.x - pb.x;
  });
  for (const person of ordered) {
    const position = layout.positions[person.id];
    if (!position) continue;
    const years = lifespan(person);
    let node;
    if (person.living) {
      node = document.createElement("div");
      node.className = "card living";
      const label = livingLabel(person);
      if (person.shown_name) { node.classList.add("named-living"); node.dataset.named = "1"; }
      node.setAttribute("aria-label", person.shown_name ? label + ". Living relative; only the name is shown." : "Living person. Details are private.");
      node.innerHTML = '<span class="card-name">' + escapeHtml(label) + '</span>';
    } else {
      node = document.createElement("a");
      node.className = `card ${sexClass(person)}`;
      node.href = personHref(person.id);
      const pic = portraitFor(portraits, person);
      const text = `<span class="card-name">${escapeHtml(person.name)}</span>${
        years ? `<span class="card-years">${escapeHtml(years)}</span>` : ""
      }`;
      if (pic) {
        node.classList.add("has-pic");
        if (pic.kind === "record") node.classList.add("pic-record");
        node.innerHTML = `<img class="card-pic" src="${escapeHtml(pic.thumb)}" alt="" loading="lazy" decoding="async" width="320" height="320"><span class="card-text">${text}</span>`;
      } else {
        node.innerHTML = text;
      }
    }
    node.dataset.id = person.id;
    node.style.left = `${position.x}px`;
    node.style.top = `${position.y}px`;
    cards.appendChild(node);
  }
}

function drawChips(db) {
  const buttons = ANCHORS.filter(([, id]) => db.byId.has(id) && !db.byId.get(id).living)
    .map(
      ([label, id]) =>
        `<button type="button" data-focus="${escapeHtml(id)}" aria-pressed="false">${escapeHtml(label)}</button>`,
    )
    .join("");
  chips.innerHTML = buttons;
  chips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-focus]");
    if (!button) return;
    focusPerson(button.dataset.focus);
  });
}

function bindPointer() {
  const active = new Map();
  let drag = null;
  let pinch = null;

  viewport.addEventListener("pointerdown", (event) => {
    if (event.target.closest("#zoom-controls")) return;
    if (event.button !== undefined && event.button !== 0) return;
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (active.size === 1) {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, vx: view.x, vy: view.y, moved: false };
    } else if (active.size === 2) {
      const points = [...active.values()];
      pinch = { dist: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1, scale: view.scale };
      drag = null;
    }
  });

  window.addEventListener("pointermove", (event) => {
    if (!active.has(event.pointerId)) return;
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (active.size >= 2 && pinch) {
      const points = [...active.values()];
      const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
      const rect = viewport.getBoundingClientRect();
      zoomAt(
        (points[0].x + points[1].x) / 2 - rect.left,
        (points[0].y + points[1].y) / 2 - rect.top,
        pinch.scale * (dist / pinch.dist),
      );
      suppressClick = true;
      viewport.classList.add("is-panning");
      return;
    }
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    suppressClick = true;
    viewport.classList.add("is-panning");
    view.x = drag.vx + dx;
    view.y = drag.vy + dy;
    applyView();
  });

  window.addEventListener("pointerup", (event) => {
    active.delete(event.pointerId);
    if (active.size < 2) pinch = null;
    if (drag && event.pointerId === drag.id) drag = null;
    if (active.size === 0) {
      viewport.classList.remove("is-panning");
      if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
    }
  });

  window.addEventListener("pointercancel", (event) => {
    active.delete(event.pointerId);
    drag = null;
    pinch = null;
    viewport.classList.remove("is-panning");
  });

  viewport.addEventListener(
    "click",
    (event) => {
      if (suppressClick) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
        return;
      }
      const living = event.target.closest(".card.living");
      if (living) showToast(living.dataset.named ? "Only this living relative's name is shown. Other details stay private." : "Living people stay private. The box only marks that a relative is there.");
    },
    true,
  );

  viewport.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, view.scale * factor);
    },
    { passive: false },
  );

  viewport.addEventListener("keydown", (event) => {
    if (event.target !== viewport) return;
    const step = event.shiftKey ? 140 : 70;
    if (event.key === "ArrowLeft") view.x += step;
    else if (event.key === "ArrowRight") view.x -= step;
    else if (event.key === "ArrowUp") view.y += step;
    else if (event.key === "ArrowDown") view.y -= step;
    else if (event.key === "+" || event.key === "=") {
      zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.scale * 1.12);
      return;
    } else if (event.key === "-" || event.key === "_") {
      zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.scale / 1.12);
      return;
    } else return;
    event.preventDefault();
    applyView();
  });

  cards.addEventListener("pointerover", (event) => {
    const card = event.target.closest("[data-id]");
    if (card) paintHot(card.dataset.id);
  });
  viewport.addEventListener("pointerleave", () => paintHot(pinnedId));
}

function bindControls() {
  document.querySelector("#zoom-in").addEventListener("click", () => {
    zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.scale * 1.15);
  });
  document.querySelector("#zoom-out").addEventListener("click", () => {
    zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.scale / 1.15);
  });
  document.querySelector("#zoom-fit").addEventListener("click", () => fitAll());
  document.querySelector("#zoom-home").addEventListener("click", () => {
    showTop();
  });
  document.querySelector("#show-cross").addEventListener("change", (event) => {
    document.body.classList.toggle("hide-cross", !event.target.checked);
  });
  document.querySelector("#zoom-controls").addEventListener("pointerdown", (event) => {
    event.stopPropagation();
  });
}

async function main() {
  document.documentElement.style.setProperty("--card-w", `${CARD_W}px`);
  document.documentElement.style.setProperty("--card-h", `${CARD_H}px`);
  bindPointer();
  bindControls();
  const db = await loadDatabase();
  portraits = await loadPortraits();
  byId = db.byId;
  layout = layoutForest(db.people);
  world.style.width = `${layout.width}px`;
  world.style.height = `${layout.height}px`;
  drawEdges();
  drawCards(db.people);
  drawChips(db);
  const living = db.people.length - db.named.length;
  intro.textContent = `${db.named.length} named people, with sources on each fact. ${living} living relatives are grey boxes; for a few of them only the name is shown. Where records disagree, both versions stay.`;
  status.remove();
  const requested = new URLSearchParams(window.location.search).get("focus");
  if (requested && layout.positions[requested]) {
    focusPerson(requested, { updateUrl: true });
  } else {
    showTop();
  }
  return true;
}

const ready = main().catch((error) => {
  status.textContent = `${error.message} Open the site through a web server (or GitHub Pages), not as a file on disk.`;
  throw error;
});

window.focusPersonOnTree = (id) => {
  ready.then(() => focusPerson(id)).catch(() => {});
};
