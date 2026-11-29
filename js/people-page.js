import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan, personHref } from "./format.js";

const content = document.querySelector("#content");

function letterOf(name) {
  const letter = (name.trim()[0] || "#").toUpperCase();
  return /[A-Z]/.test(letter) ? letter : "#";
}

loadDatabase()
  .then((db) => {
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
            return `<li><a href="${personHref(person.id)}">${escapeHtml(person.name)}</a>${meta}</li>`;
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
