import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan } from "./format.js";

const input = document.querySelector("#site-search");
const list = document.querySelector("#search-list");

if (input && list) {
  const onTree = document.body.dataset.page === "tree";
  let people = [];
  let options = [];
  let active = -1;
  let ready = null;

  function database() {
    if (!ready) {
      ready = loadDatabase().catch((error) => {
        ready = null;
        throw error;
      });
    }
    return ready;
  }

  database()
    .then((db) => {
      people = db.named;
      if (input.value.trim()) render(input.value);
    })
    .catch(() => {
      people = [];
    });

  function score(person, query) {
    const names = [person.name, ...(person.alt_spellings || [])];
    const tokens = query.split(/\s+/).filter(Boolean);
    let best = 0;
    for (const name of names) {
      const hay = name.toLowerCase();
      if (hay === query) best = Math.max(best, 100);
      else if (hay.startsWith(query)) best = Math.max(best, 80);
      else if (hay.split(/\s+/).some((word) => word.startsWith(query))) best = Math.max(best, 70);
      else if (hay.includes(query)) best = Math.max(best, 50);
    }
    if (tokens.length > 1) {
      const blob = names.join(" ").toLowerCase();
      if (tokens.every((token) => blob.includes(token))) best = Math.max(best, 65);
    }
    return best;
  }

  function highlight(name, query) {
    const source = escapeHtml(name);
    const needle = escapeHtml(query);
    if (!needle) return source;
    const pattern = new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
    return source.replace(pattern, "<mark>$1</mark>");
  }

  function closeList() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    active = -1;
  }

  function choose(index) {
    const option = options[index];
    if (!option) return;
    window.location.href = `person.html?id=${encodeURIComponent(option.id)}`;
  }

  function render(query) {
    const q = query.trim().toLowerCase();
    if (!q || !people.length) {
      options = [];
      closeList();
      return;
    }
    options = people
      .map((person) => ({ person, score: score(person, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name, "en"))
      .slice(0, 12)
      .map((item) => item.person);
    if (!options.length) {
      list.innerHTML = `<li class="search-note">No named person matches that.</li>`;
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      return;
    }
    list.innerHTML = options
      .map((person, index) => {
        const years = lifespan(person);
        const treeButton = onTree
          ? `<button type="button" class="result-tree" data-focus="${escapeHtml(person.id)}">In tree</button>`
          : "";
        return `<li role="option" id="search-opt-${index}" ${index === active ? 'aria-selected="true" class="is-active"' : ""}>
          <a href="person.html?id=${encodeURIComponent(person.id)}">
            <span class="result-name">${highlight(person.name, q)}</span>
            ${years ? `<span class="result-meta">${escapeHtml(years)}</span>` : ""}
          </a>
          ${treeButton}
        </li>`;
      })
      .join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function move(delta) {
    if (!options.length) return;
    active = (active + delta + options.length) % options.length;
    render(input.value);
    const current = document.getElementById(`search-opt-${active}`);
    current?.scrollIntoView({ block: "nearest" });
  }

  input.addEventListener("input", () => {
    active = -1;
    render(input.value);
  });

  input.addEventListener("focus", () => {
    if (input.value.trim()) render(input.value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      if (active >= 0) {
        event.preventDefault();
        choose(active);
      }
    } else if (event.key === "Escape") {
      closeList();
    }
  });

  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-focus]");
    if (!button) return;
    event.preventDefault();
    const id = button.getAttribute("data-focus");
    closeList();
    input.value = "";
    if (typeof window.focusPersonOnTree === "function") window.focusPersonOnTree(id);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search")) closeList();
  });
}
