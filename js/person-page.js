import { loadDatabase, relatives } from "./data.js";
import {
  comparePeople,
  confidenceClass,
  escapeHtml,
  formatEventDate,
  imagesForFact,
  isFamilySearchUrl,
  lifespan,
  personHref,
  photoSrc,
  safeHttpUrl,
  sourceLinkText,
  treeHref,
} from "./format.js";
import { loadPortraits, portraitFor, portraitTag } from "./portraits.js";

const content = document.querySelector("#content");
const dialog = document.querySelector("#lightbox");
const dialogImage = document.querySelector("#lightbox-img");
const dialogCaption = document.querySelector("#lightbox-caption");
const dialogSource = document.querySelector("#lightbox-source");
const dialogPrev = document.querySelector("#lightbox-prev");
const dialogNext = document.querySelector("#lightbox-next");

let photos = [];
let photoIndex = 0;
let allPhotos = [];

function sourceItem(source) {
  const url = safeHttpUrl(source?.url);
  const title = escapeHtml(sourceLinkText(source));
  const cls = isFamilySearchUrl(url) ? ` class="fs-link"` : "";
  if (!url) return `<li>${title}</li>`;
  return `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"${cls}>${title}</a></li>`;
}

function eventBlock(label, event) {
  if (!event || (!event.date && !event.place && !event.note && !event.precision)) {
    return `<section class="event"><h2>${label}</h2><p class="empty">Not recorded in this compilation.</p></section>`;
  }
  const date = formatEventDate(event);
  const parts = [escapeHtml(date || "Date not recorded")];
  if (event.place) parts.push(escapeHtml(event.place));
  const note = event.note
    ? `<p class="record-note"><span>Note</span>${escapeHtml(event.note)}</p>`
    : "";
  return `<section class="event"><h2>${label}</h2><p class="event-line">${parts.join(" · ")}</p>${note}</section>`;
}

function relativeItem(person) {
  if (person.living) return `<li><span class="living-pill">Living</span></li>`;
  const years = lifespan(person);
  return `<li><a href="${personHref(person.id)}">${escapeHtml(person.name)}</a>${
    years ? `<span class="rel-years">${escapeHtml(years)}</span>` : ""
  }</li>`;
}

function relativeBlock(title, people) {
  if (!people.length) return "";
  const items = people.slice().sort(comparePeople).map(relativeItem).join("");
  return `<div class="rel-block"><h2>${title}</h2><ul class="rel-list">${items}</ul></div>`;
}

function factThumbs(fact, person) {
  const photos = imagesForFact(fact, person.photos || [], allPhotos);
  if (!photos.length) return "";
  const thumbs = photos
    .map((photo) => {
      const caption = escapeHtml(photo.caption || "Saved copy of this record");
      return `<button type="button" class="src-thumb" data-open-photo="1" data-photo-file="${escapeHtml(photo.filename)}" aria-label="View saved copy: ${caption}"><img src="${escapeHtml(photoSrc(photo.filename))}" alt="${caption}"></button>`;
    })
    .join("");
  return thumbs
    ? `<div class="src-pics"><p class="src-pics-label">Saved copy on this site</p><div class="src-thumbs">${thumbs}</div></div>`
    : "";
}

function factItem(fact, person) {
  const confidence = fact.confidence || "UNLABELED";
  const sources = (fact.sources || []).map(sourceItem).join("");
  return `<li class="fact"><span class="badge ${confidenceClass(fact.confidence)}">${escapeHtml(confidence)}</span><p>${escapeHtml(fact.text || "")}</p>${factThumbs(fact, person)}${
    sources ? `<ul class="sources">${sources}</ul>` : ""
  }</li>`;
}

function gallery(person) {
  photos = Array.isArray(person.photos) ? person.photos : [];
  if (!photos.length) {
    return `<section><h2>Photographs and records</h2><p class="empty">No photograph or record image is on file.</p></section>`;
  }
  const figures = photos
    .map((photo, index) => {
      const caption = escapeHtml(photo.caption || "Record image");
      const url = safeHttpUrl(photo.source_url);
      const source = url
        ? ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${isFamilySearchUrl(url) ? "Original at FamilySearch (free account needed to view)" : "Source"}</a>`
        : "";
      return `<figure class="shot"><button type="button" data-open-photo="${index}"><img src="${escapeHtml(photoSrc(photo.filename))}" alt="${caption}"></button><figcaption>${caption}${source}</figcaption></figure>`;
    })
    .join("");
  return `<section><h2>Photographs and records</h2><div class="gallery">${figures}</div></section>`;
}

function showPhoto(index) {
  if (!photos.length) return;
  photoIndex = (index + photos.length) % photos.length;
  const photo = photos[photoIndex];
  const caption = photo.caption || "Record image";
  dialogImage.src = photoSrc(photo.filename);
  dialogImage.alt = caption;
  dialogCaption.textContent = caption;
  const url = safeHttpUrl(photo.source_url);
  if (url) {
    dialogSource.hidden = false;
    dialogSource.href = url;
    dialogSource.textContent = isFamilySearchUrl(url)
      ? "Original at FamilySearch (free account needed to view)"
      : "Source";
  } else {
    dialogSource.hidden = true;
    dialogSource.removeAttribute("href");
  }
  const multiple = photos.length > 1;
  dialogPrev.hidden = !multiple;
  dialogNext.hidden = !multiple;
  if (!dialog.open) dialog.showModal();
}

function renderLiving() {
  document.title = "Living · Ralston Family Tree";
  content.innerHTML = `<p class="kicker">Private</p>
    <h1>Living</h1>
    <p>Details for living people are not published. A grey box in the tree only marks that a relative is there.</p>
    <p><a href="index.html">Back to Start here</a></p>`;
}

function renderMissing() {
  document.title = "Not found · Ralston Family Tree";
  content.innerHTML = `<h1>Person not found</h1>
    <p>No one in this compilation uses that id.</p>
    <p><a href="people.html">Browse named people</a></p>`;
}

function namedPhotoCatalog(db) {
  const list = [];
  const seen = new Set();
  for (const entry of db.people || []) {
    if (entry.living) continue;
    for (const photo of entry.photos || []) {
      if (!photo?.filename || seen.has(photo.filename)) continue;
      seen.add(photo.filename);
      list.push(photo);
    }
  }
  return list;
}

let portraits = { people: {} };

function headerPortrait(person) {
  const pic = portraitFor(portraits, person);
  if (!pic) return "";
  const index = (person.photos || []).findIndex((item) => item.filename === pic.file);
  if (index < 0) return "";
  const alt = `${pic.label || "Picture"} for ${person.name}`;
  return `<figure class="person-portrait">
      <button type="button" data-open-photo="${index}" aria-label="Enlarge: ${escapeHtml(alt)}"><img src="${escapeHtml(pic.thumb)}" alt="${escapeHtml(alt)}" width="320" height="320"></button>
      <figcaption>${portraitTag(pic)}<span class="person-portrait-hint">Tap to enlarge</span></figcaption>
    </figure>`;
}

function renderPerson(person, db) {
  document.title = `${person.name} · Ralston Family Tree`;
  const alts = (person.alt_spellings || []).filter(Boolean);
  const parents = relatives(person, "parents", db);
  const spouses = relatives(person, "spouses", db);
  const children = relatives(person, "children", db);
  const anyLiving = [...parents, ...spouses, ...children].some((relative) => relative.living);
  const facts = Array.isArray(person.facts) ? person.facts : [];
  allPhotos = namedPhotoCatalog(db);
  const years = lifespan(person);
  content.innerHTML = `<p class="print-only">Ralston Family Tree</p>
    <p class="kicker">Person</p>
    <div class="person-head${portraitFor(portraits, person) ? " has-portrait" : ""}">
      ${headerPortrait(person)}
      <div class="person-head-text">
        <h1>${escapeHtml(person.name)}</h1>
        ${alts.length ? `<p class="alts">Also recorded as ${alts.map((name) => escapeHtml(name)).join(", ")}</p>` : ""}
        ${years ? `<p class="lifespan">${escapeHtml(years)}</p>` : ""}
      </div>
    </div>
    <p class="page-actions"><a href="${treeHref(person.id)}">Show in the tree</a> · <a href="sources.html#badges">How to read the badges</a></p>
    <div class="vitals">${eventBlock("Birth", person.birth)}${eventBlock("Death", person.death)}</div>
    ${
      parents.length || spouses.length || children.length
        ? `<section>
            ${relativeBlock("Parents", parents)}
            ${relativeBlock("Spouses", spouses)}
            ${relativeBlock("Children", children)}
            ${anyLiving ? `<p class="privacy-note">People marked Living are in the tree so a generation is not dropped. Their names and dates are not published.</p>` : ""}
          </section>`
        : `<p class="empty">No parents, spouses, or children are linked in this compilation.</p>`
    }
    ${person.short_bio ? `<section><h2>Life</h2><p class="bio">${escapeHtml(person.short_bio)}</p></section>` : ""}
    <section><h2>Facts</h2>${
      facts.length ? `<ol class="facts">${facts.map((fact) => factItem(fact, person)).join("")}</ol>` : `<p class="empty">No facts are recorded.</p>`
    }</section>
    ${gallery(person)}
    <p class="site-foot">Conflicts in the records are kept in the notes and the fact list. They are not forced into one story.</p>`;
}

function showOnePhoto(photo) {
  const caption = photo.caption || "Record image";
  dialogImage.src = photoSrc(photo.filename);
  dialogImage.alt = caption;
  dialogCaption.textContent = caption;
  const url = safeHttpUrl(photo.source_url);
  if (url) {
    dialogSource.hidden = false;
    dialogSource.href = url;
    dialogSource.textContent = isFamilySearchUrl(url)
      ? "Original at FamilySearch (free account needed to view)"
      : "Source";
  } else {
    dialogSource.hidden = true;
    dialogSource.removeAttribute("href");
  }
  dialogPrev.hidden = true;
  dialogNext.hidden = true;
  if (!dialog.open) dialog.showModal();
}

content.addEventListener("click", (event) => {
  const button = event.target.closest("[data-open-photo]");
  if (!button) return;
  const file = button.dataset.photoFile;
  if (file) {
    const index = photos.findIndex((item) => item.filename === file);
    if (index >= 0) showPhoto(index);
    else {
      const photo = allPhotos.find((item) => item.filename === file);
      if (photo) showOnePhoto(photo);
    }
    return;
  }
  showPhoto(Number(button.dataset.openPhoto));
});

dialogPrev.addEventListener("click", () => showPhoto(photoIndex - 1));
dialogNext.addEventListener("click", () => showPhoto(photoIndex + 1));
document.querySelector("#lightbox-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") showPhoto(photoIndex + 1);
  if (event.key === "ArrowLeft") showPhoto(photoIndex - 1);
});

loadDatabase()
  .then(async (db) => {
    portraits = await loadPortraits();
    const id = new URLSearchParams(window.location.search).get("id") || "";
    const person = db.byId.get(id);
    if (!person) {
      renderMissing();
      return;
    }
    if (person.living) {
      renderLiving();
      return;
    }
    renderPerson(person, db);
  })
  .catch((error) => {
    content.innerHTML = `<p class="load-error">${escapeHtml(error.message)} Open the site through a web server (or GitHub Pages), not as a file on disk.</p>`;
  });
