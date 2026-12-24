import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan, personHref, photoSrc, safeHttpUrl, isFamilySearchUrl } from "./format.js";
import { loadPortraits, portraitFor, portraitHtml, portraitTag } from "./portraits.js";

const content = document.querySelector("#content");

function letterOf(name) {
  const letter = (name.trim()[0] || "#").toUpperCase();
  return /[A-Z]/.test(letter) ? letter : "#";
}

let portraits = { people: {} };

loadDatabase()
  .then(async (db) => {
    portraits = await loadPortraits();
    const named = db.named.slice().sort((a, b) => a.name.localeCompare(b.name, "en"));
    const groups = new Map();
    for (const person of named) {
      const letter = letterOf(person.name);
      if (!groups.has(letter)) groups.set(letter, []);
      groups.get(letter).push(person);
    }
    const letters = [...groups.keys()];
    const nav = letters
      .map((letter) => `<a href="#letter-${escapeHtml(letter)}">${escapeHtml(letter)}</a>`)
      .join("");
    const sections = letters
      .map((letter) => {
        const items = groups
          .get(letter)
          .map((person) => {
            const bits = [];
            const years = lifespan(person);
            if (years) bits.push(years);
            if (person.birth?.place) bits.push(person.birth.place);
            const meta = bits.length ? `<span class="index-meta">${escapeHtml(bits.join(" · "))}</span>` : "";
            const pic = portraitFor(portraits, person);
            if (!pic) return `<li class="index-row"><span class="index-thumb-slot" aria-hidden="true"></span><span class="index-text"><a href="${personHref(person.id)}">${escapeHtml(person.name)}</a>${meta}</span></li>`;
            return `<li class="index-row has-thumb">${portraitHtml(pic, person, { size: "sm" })}<span class="index-text"><a href="${personHref(person.id)}">${escapeHtml(person.name)}</a>${meta}${pic.kind === "record" ? portraitTag(pic) : ""}</span></li>`;
          })
          .join("");
        return `<section><h2 id="letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h2><ul class="index-list">${items}</ul></section>`;
      })
      .join("");
    content.innerHTML = `<p class="kicker">Index</p>
      <h1>Named people</h1>
      <p>${named.length} people with a page. Living relatives are not listed.</p>
      <nav class="letter-nav" aria-label="Letters">${nav}</nav>
      ${sections}
      <p class="site-foot">Search in the header also matches alternate spellings.</p>`;
  })
  .catch((error) => {
    content.innerHTML = `<p class="load-error">${escapeHtml(error.message)} Open the site through a web server (or GitHub Pages), not as a file on disk.</p>`;
  });

// Tap a small photo to see the saved full-size picture.
const lightbox = document.querySelector("#lightbox");
if (lightbox) {
  const img = lightbox.querySelector("#lightbox-img");
  const captionEl = lightbox.querySelector("#lightbox-caption");
  const sourceEl = lightbox.querySelector("#lightbox-source");
  content.addEventListener("click", (event) => {
    const button = event.target.closest("[data-portrait-file]");
    if (!button) return;
    const entry = portraits.people?.[button.dataset.portraitPerson];
    if (!entry) return;
    const caption = entry.caption || entry.label || "Saved picture";
    img.src = photoSrc(entry.file);
    img.alt = caption;
    captionEl.textContent = `${entry.label}: ${caption}`;
    const url = safeHttpUrl(entry.source_url);
    sourceEl.hidden = !url;
    if (url) {
      sourceEl.href = url;
      sourceEl.textContent = isFamilySearchUrl(url) ? "Original at FamilySearch (free account needed to view)" : "Original source";
    }
    if (!lightbox.open) lightbox.showModal();
  });
  lightbox.querySelector("#lightbox-close").addEventListener("click", () => lightbox.close());
}
