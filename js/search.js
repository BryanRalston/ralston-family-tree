import { loadDatabase } from "./data.js";
import { escapeHtml, lifespan } from "./format.js";

// v4: search finds people (by name or other recorded spellings), places, stories and branch pages.
const input = document.querySelector("#site-search");
const list = document.querySelector("#search-list");

if (input && list) {
  const onTree = document.body.dataset.page === "tree";
  let people = [];
  let places = [];
  let stories = [];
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

  async function loadExtra(name) {
    try {
      const r = await fetch(new URL("../data/" + name + ".json", import.meta.url));
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  database()
    .then(async (db) => {
      people = db.named;
      const pl = await loadExtra("places");
      places = pl?.places || [];
      stories = Array.isArray(db.stories) ? db.stories : [];
      if (input.value.trim()) render(input.value);
    })
    .catch(() => {
      people = [];
    });

  function textScore(text, query) {
    const hay = String(text || "").toLowerCase();
    if (!hay) return 0;
    if (hay === query) return 100;
    if (hay.startsWith(query)) return 80;
    if (hay.split(/[\s,()]+/).some((word) => word.startsWith(query))) return 70;
    if (hay.includes(query)) return 50;
    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => hay.includes(t))) return 60;
    return 0;
  }

  function score(person, query) {
    const names = [person.name, ...(person.alt_spellings || [])];
    return Math.max(0, ...names.map((n) => textScore(n, query)));
  }

  function highlight(name, query) {
    const source = escapeHtml(name);
    const needle = escapeHtml(query);
    if (!needle) return source;
    const special = /[.*+?^$()|[\]\\{}]/g;
    const pattern = new RegExp("(" + needle.replace(special, "\\$&") + ")", "ig");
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
    window.location.href = option.href;
  }

  function optionHtml(option, index, q) {
    const treeButton = onTree && option.kind === "person"
      ? '<button type="button" class="result-tree" data-focus="' + escapeHtml(option.id) + '">In tree</button>'
      : "";
    const kind = option.kind === "person" ? "" : '<span class="result-kind">' + escapeHtml(option.kindLabel) + "</span>";
    return '<li role="option" id="search-opt-' + index + '" ' + (index === active ? 'aria-selected="true" class="is-active"' : "") + ">" +
      '<a href="' + escapeHtml(option.href) + '">' + kind +
      '<span class="result-name">' + highlight(option.label, q) + "</span>" +
      (option.meta ? '<span class="result-meta">' + escapeHtml(option.meta) + "</span>" : "") +
      "</a>" + treeButton + "</li>";
  }

  function render(query) {
    const q = query.trim().toLowerCase();
    if (!q || !people.length) {
      options = [];
      closeList();
      return;
    }
    const peopleHits = people
      .map((person) => ({ person, score: score(person, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name, "en"))
      .slice(0, 8)
      .map((item) => ({ kind: "person", id: item.person.id, label: item.person.name, meta: lifespan(item.person), href: "person.html?id=" + encodeURIComponent(item.person.id) }));

    const placeHits = places
      .map((pl) => ({ pl, score: textScore(pl.name, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ pl }) => {
        const n = new Set((pl.events || []).map((e) => e.person)).size;
        return { kind: "place", kindLabel: "Place", label: pl.name, meta: n + (n === 1 ? " person" : " people") + " · map", href: "map.html#place=" + encodeURIComponent(pl.id) };
      });

    const storyHits = stories
      .map((s) => ({ s, score: Math.max(textScore(s.title, q), textScore(s.summary, q) ? 40 : 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ s }) => ({ kind: "story", kindLabel: "Story", label: s.title, meta: "", href: "stories.html#" + encodeURIComponent(s.id) }));

    const branchHits = ["Ralston", "Barrett", "Gusack", "Schaefer"]
      .filter((b) => textScore(b, q) > 0)
      .map((b) => ({ kind: "branch", kindLabel: "Branch", label: "The " + b + " branch", meta: "overview", href: "branches.html?b=" + b.toLowerCase() }));

    const groups = [
      ["People", peopleHits],
      ["Places", placeHits],
      ["Stories", storyHits],
      ["Branches", branchHits],
    ].filter(([, hits]) => hits.length);

    options = groups.flatMap(([, hits]) => hits);
    if (!options.length) {
      list.innerHTML = '<li class="search-note">Nothing matches that. Try a name, a place such as Brooklyn, or a word from a story.</li>';
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      return;
    }
    let index = 0;
    list.innerHTML = groups.map(([title, hits]) =>
      (groups.length > 1 || title !== "People" ? '<li class="search-group" role="presentation">' + title + "</li>" : "") +
      hits.map((o) => optionHtml(o, index++, q)).join("")).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function move(delta) {
    if (!options.length) return;
    active = (active + delta + options.length) % options.length;
    render(input.value);
    const current = document.getElementById("search-opt-" + active);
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
      } else if (options.length) {
        event.preventDefault();
        choose(0);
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
