import { loadDatabase } from "./data.js";
import { escapeHtml, personHref, lifespan, confidenceClass } from "./format.js";
import { loadPortraits, portraitFor } from "./portraits.js";
import { loadJson, relationship, nameOf, explainTerm, glossary, BRANCH_ORDER } from "./family.js";

const content = document.querySelector("#content");
let db = null;
let learn = null;
let portraits = { people: {} };

function surnameKey(p) {
  const parts = (p.name || "").replace(/\(.*?\)/g, "").trim().split(/\s+/);
  const last = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  return last + " " + parts[0];
}

function options(selected) {
  const list = db.named.slice().sort((a, b) => surnameKey(a).localeCompare(surnameKey(b), "en"));
  return '<option value="">Choose a person…</option>' + list.map((p) => {
    const y = lifespan(p);
    return '<option value="' + escapeHtml(p.id) + '"' + (p.id === selected ? " selected" : "") + ">" + escapeHtml(p.name) + (y ? " (" + escapeHtml(y) + ")" : "") + "</option>";
  }).join("");
}

function linkName(id) {
  const p = db.byId.get(id);
  if (!p) return "";
  if (p.living) return '<span class="step living">' + escapeHtml(p.shown_name || 'Living') + '</span>';
  return '<a class="step" href="' + personHref(id) + '">' + escapeHtml(p.name) + "</a>";
}

function stepLabel(a, b) {
  const A = db.byId.get(a), B = db.byId.get(b);
  const Bp = db.byId.get(b);
  if ((A.parents || []).includes(b)) return Bp.sex === "M" ? "father" : Bp.sex === "F" ? "mother" : "parent";
  if ((A.children || []).includes(b)) return Bp.sex === "M" ? "son" : Bp.sex === "F" ? "daughter" : "child";
  if ((A.spouses || []).includes(b)) return Bp.living ? "spouse" : Bp.sex === "M" ? "husband" : Bp.sex === "F" ? "wife" : "spouse";
  return "linked to";
}

function chain(path) {
  if (!path || path.length < 2) return "";
  const items = [];
  path.forEach((id, i) => {
    if (i > 0) items.push('<li><span class="arrow">→ ' + stepLabel(path[i - 1], id) + " →</span></li>");
    items.push("<li>" + linkName(id) + "</li>");
  });
  return '<ol class="chain" aria-label="Path through the family">' + items.join("") + "</ol>";
}

function termHtml(term) {
  return '<button type="button" class="term" data-term="' + escapeHtml(term) + '" aria-expanded="false">' + escapeHtml(term) + "</button>";
}

function endPunct(text) { return /\.$/.test(text) ? "" : "."; }

function renderRelated() {
  const params = new URLSearchParams(location.search);
  const a = params.get("a") || "";
  let b = params.get("b") || "";
  const box = document.querySelector("#rel-result");
  const A = db.byId.get(a), B = db.byId.get(b);
  if (!a || !b || !A || !B || A.living || B.living) {
    box.innerHTML = '<p class="section-hint">Pick two people to see how they are related.</p>';
    return;
  }
  if (a === b) { box.innerHTML = "<p>That is the same person twice. Pick two different people.</p>"; return; }
  const r = relationship(db, a, b);
  const an = escapeHtml(A.name), bn = escapeHtml(B.name);
  let sentence = "";
  let extra = "";
  if (!r) {
    sentence = "No link between " + bn + " and " + an + " is recorded in this tree.";

  } else if (r.kind === "path") {
    sentence = bn + " and " + an + " are linked through the family, but not by a direct line of ancestors, so there is no single relationship word.";
    extra = "<p>Here is the shortest path between them:</p>";
  } else {
    if (r.kind === "inlaw") {
      sentence = bn + " is the " + termHtml(r.term) + (/\.$/.test(r.term) ? "" : ".");
    } else {
      sentence = bn + " is the " + termHtml(r.term) + " of " + an + endPunct(an);
    }
    if (r.reverse) extra = "<p>" + an + " is the " + termHtml(r.reverse) + " of " + bn + endPunct(bn) + "</p>";
    if (r.kind === "blood" && r.common && r.common !== a && r.common !== b) extra += '<p>Their closest shared ancestor in this tree: <a href="' + personHref(r.common) + '">' + escapeHtml(nameOf(db, r.common)) + "</a>.</p>";
  }
  const livingNote = r && r.path && r.path.some((id) => db.byId.get(id)?.living) ? '<p class="privacy-note">Steps marked Living are relatives whose names are kept private; for a few living relatives only the name is shown.</p>' : "";
  box.innerHTML = '<p class="rel-sentence">' + sentence + "</p>" + extra + (r && r.path ? chain(r.path) : "") + livingNote +
    '<p class="section-hint">Tap an underlined relationship word to see what it means. Relationship words follow the links in this tree; where a link is tree-reported or a guess, the person’s facts say so.</p>';
}

// ---------- quiz ----------
let quizOrder = [];
let quizIndex = 0;
let quizScore = 0;
let quizAnswered = false;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function startQuiz() {
  quizOrder = shuffle(learn.quiz).slice(0, 10);
  quizIndex = 0; quizScore = 0;
  renderQuiz();
}

function renderQuiz() {
  const box = document.querySelector("#quiz-box");
  if (!quizOrder.length) { startQuiz(); return; }
  if (quizIndex >= quizOrder.length) {
    box.innerHTML = '<div class="quiz-card"><p class="quiz-q">You got ' + quizScore + " out of " + quizOrder.length + ' right.</p><button type="button" class="btn" data-quiz-again>Play again with new questions</button></div>';
    return;
  }
  const q = quizOrder[quizIndex];
  quizAnswered = false;
  const order = shuffle(q.choices.map((c, i) => ({ c, i })));
  box.innerHTML = '<div class="quiz-card"><div class="quiz-top"><span>Question ' + (quizIndex + 1) + " of " + quizOrder.length + "</span><span>Score: " + quizScore + "</span></div>" +
    '<p class="quiz-q">' + escapeHtml(q.question) + '</p><div class="quiz-choices">' +
    order.map((o) => '<button type="button" data-answer="' + o.i + '">' + escapeHtml(o.c) + "</button>").join("") + "</div>" +
    '<div class="quiz-feedback" id="quiz-feedback" aria-live="polite"></div></div>';
}

function answerQuiz(button) {
  if (quizAnswered) return;
  quizAnswered = true;
  const q = quizOrder[quizIndex];
  const chosen = Number(button.dataset.answer);
  for (const b of document.querySelectorAll("#quiz-box [data-answer]")) {
    if (Number(b.dataset.answer) === q.answer) b.classList.add("correct");
    b.disabled = true;
  }
  if (chosen === q.answer) quizScore += 1; else button.classList.add("wrong");
  const p = db.byId.get(q.person);
  document.querySelector("#quiz-feedback").innerHTML = "<p>" + (chosen === q.answer ? "Right! " : "Not quite. ") +
    (p && !p.living ? 'Learn more on <a href="' + personHref(p.id) + '">' + escapeHtml(p.name) + "’s page</a>." : "") +
    '</p><button type="button" class="btn" data-quiz-next>' + (quizIndex + 1 >= quizOrder.length ? "See my score" : "Next question") + "</button>";
}

// ---------- flashcards ----------
let cards = [];
let cardIndex = 0;
let cardBack = false;
let cardBranch = "all";

function buildCards() {
  cards = db.named.filter((p) => p.short_bio && (cardBranch === "all" || (learn.branches[p.id] || []).includes(cardBranch)));
}

function firstSentences(text, max) {
  const bio = (text || "").replace(/\s+/g, " ").trim();
  if (bio.length <= max) return bio;
  const cut = bio.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return (stop > 80 ? cut.slice(0, stop + 1) : cut.replace(/\s+\S*$/, "") + "…");
}

function renderCard() {
  const box = document.querySelector("#flash-box");
  if (!cards.length) buildCards();
  if (!cards.length) { box.innerHTML = "<p>No cards.</p>"; return; }
  cardIndex = (cardIndex + cards.length) % cards.length;
  const p = cards[cardIndex];
  const pic = portraitFor(portraits, p);
  const years = lifespan(p);
  const front = (pic ? '<img class="fc-pic" src="' + escapeHtml(pic.thumb) + '" alt="">' : "") +
    '<span class="fc-name">' + escapeHtml(p.name) + "</span>" + (years ? "<span>" + escapeHtml(years) + "</span>" : "") +
    '<span class="section-hint">Tap the card to see who they were.</span>';
  const back = (pic ? '<img class="fc-pic" src="' + escapeHtml(pic.thumb) + '" alt="">' : "") +
    '<span class="fc-name">' + escapeHtml(p.name) + "</span>" +
    '<span class="fc-back">' + escapeHtml(firstSentences(p.short_bio, 320)) + "</span>" +
    '<a href="' + personHref(p.id) + '">Open their page ›</a>';
  box.innerHTML = '<div class="flashcard" id="flashcard" role="button" tabindex="0" aria-label="Flashcard. Tap to flip.">' + (cardBack ? back : front) + "</div>" +
    '<div class="flash-controls"><button type="button" class="btn secondary" data-card-prev>‹ Previous</button>' +
    '<button type="button" class="btn" data-card-flip>Flip</button>' +
    '<button type="button" class="btn secondary" data-card-next>Next ›</button>' +
    '<button type="button" class="btn secondary" data-card-shuffle>Shuffle</button>' +
    '<span class="section-hint">Card ' + (cardIndex + 1) + " of " + cards.length + "</span></div>";
}

function render() {
  document.title = "Learn · Ralston Family Tree";
  const params = new URLSearchParams(location.search);
  content.innerHTML = '<p class="kicker">Learn about our family</p><h1>Learn</h1>' +
    "<p>Find out how two relatives are related, test yourself with a quiz, or flip through cards about each person.</p>" +
    '<div class="learn-cards">' +
      '<a class="learn-card" href="#related"><span class="title">How are they related?</span><span class="desc">Pick two people and see the relationship and the path between them.</span></a>' +
      '<a class="learn-card" href="#quiz"><span class="title">Family quiz</span><span class="desc">Ten questions about our ancestors, with a link to learn more.</span></a>' +
      '<a class="learn-card" href="#flashcards"><span class="title">Flashcards</span><span class="desc">One person per card. Tap to see a short life summary.</span></a>' +
    "</div>" +
    '<section class="learn-panel" id="related"><h2>How are they related?</h2>' +
      '<div class="pick-row"><div class="pick"><label for="rel-a">First person</label><select id="rel-a">' + options(params.get("a") || "john-j-ralston-sr") + "</select></div>" +
      '<div class="pick"><label for="rel-b">Second person</label><select id="rel-b">' + options(params.get("b") || "") + "</select></div>" +
      '<div><button type="button" class="btn" id="rel-go">Show</button></div></div>' +
      '<div class="rel-result" id="rel-result" aria-live="polite"></div></section>' +
    '<section class="learn-panel" id="quiz"><h2>Family quiz</h2><p>Each round has ten questions. Every answer links to the person it is about.</p><div id="quiz-box"></div></section>' +
    '<section class="learn-panel" id="flashcards"><h2>Flashcards</h2>' +
      '<div class="branch-tabs" role="group" aria-label="Choose cards">' + ["all"].concat(BRANCH_ORDER).map((b) => '<button type="button" class="chip-btn" data-card-branch="' + b + '" aria-pressed="' + (b === "all") + '">' + (b === "all" ? "Everyone" : b) + "</button>").join("") + "</div>" +
      '<div id="flash-box"></div></section>' +
    '<section class="learn-panel" id="words"><h2>Relationship words</h2><dl class="gloss">' + glossary().map((g) => "<dt>" + escapeHtml(g.term) + "</dt><dd>" + escapeHtml(g.text) + "</dd>").join("") + "</dl></section>";
  renderRelated();
  startQuiz();
  buildCards();
  renderCard();
  const hash = location.hash.replace("#", "");
  if (hash) setTimeout(() => document.getElementById(hash)?.scrollIntoView(), 50);
}

content.addEventListener("click", (event) => {
  const t = event.target;
  if (t.closest("#rel-go")) {
    const a = document.querySelector("#rel-a").value, b = document.querySelector("#rel-b").value;
    const url = new URL(location.href);
    if (a) url.searchParams.set("a", a); else url.searchParams.delete("a");
    if (b) url.searchParams.set("b", b); else url.searchParams.delete("b");
    url.hash = "related";
    history.replaceState(null, "", url);
    renderRelated();
    return;
  }
  const term = t.closest("[data-term]");
  if (term) {
    const host = term.parentElement;
    const old = host.querySelector(".term-explain");
    if (old) { old.remove(); term.setAttribute("aria-expanded", "false"); return; }
    const info = explainTerm(term.dataset.term);
    const note = document.createElement("span");
    note.className = "term-explain";
    note.textContent = info ? info.text : "A family relationship word.";
    host.appendChild(note);
    term.setAttribute("aria-expanded", "true");
    return;
  }
  const ans = t.closest("[data-answer]");
  if (ans) { answerQuiz(ans); return; }
  if (t.closest("[data-quiz-next]")) { quizIndex += 1; renderQuiz(); return; }
  if (t.closest("[data-quiz-again]")) { startQuiz(); return; }
  if (t.closest("#flashcard") && !t.closest("a")) { cardBack = !cardBack; renderCard(); return; }
  if (t.closest("[data-card-flip]")) { cardBack = !cardBack; renderCard(); return; }
  if (t.closest("[data-card-next]")) { cardIndex += 1; cardBack = false; renderCard(); return; }
  if (t.closest("[data-card-prev]")) { cardIndex -= 1; cardBack = false; renderCard(); return; }
  if (t.closest("[data-card-shuffle]")) { cards = shuffle(cards); cardIndex = 0; cardBack = false; renderCard(); return; }
  const cb = t.closest("[data-card-branch]");
  if (cb) {
    cardBranch = cb.dataset.cardBranch;
    for (const x of content.querySelectorAll("[data-card-branch]")) x.setAttribute("aria-pressed", String(x === cb));
    buildCards(); cardIndex = 0; cardBack = false; renderCard();
  }
});

content.addEventListener("change", (event) => {
  if (event.target.id === "rel-a" || event.target.id === "rel-b") {
    const a = document.querySelector("#rel-a").value, b = document.querySelector("#rel-b").value;
    const url = new URL(location.href);
    if (a) url.searchParams.set("a", a); else url.searchParams.delete("a");
    if (b) url.searchParams.set("b", b); else url.searchParams.delete("b");
    history.replaceState(null, "", url);
    renderRelated();
  }
});

content.addEventListener("keydown", (event) => {
  if (event.target.id === "flashcard" && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); cardBack = !cardBack; renderCard(); document.querySelector("#flashcard")?.focus(); }
});

Promise.all([loadDatabase(), loadJson("learn"), loadPortraits()])
  .then(([database, l, pics]) => { db = database; learn = l; portraits = pics; render(); })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
