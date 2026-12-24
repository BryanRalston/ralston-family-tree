import { loadDatabase } from "./data.js";
import { confidenceClass, escapeHtml, safeHttpUrl, lifespan, personHref } from "./format.js";
import { loadPortraits, portraitFor } from "./portraits.js";

const content = document.querySelector("#content");
let portraits = { people: {} };

function sourceItem(source) {
  const url = safeHttpUrl(source?.url);
  const title = escapeHtml(source?.title || url || "Source");
  if (!url) return "<li>" + title + "</li>";
  return '<li><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + title + "</a></li>";
}

function storyArticle(story) {
  const details = (story.details || []).map((line) => "<li>" + escapeHtml(line) + "</li>").join("");
  const sources = (story.sources || []).map(sourceItem).join("");
  return '<article class="story" id="' + escapeHtml(story.id) + '">' +
    '<span class="badge ' + confidenceClass(story.confidence) + '">' + escapeHtml(story.confidence || "UNLABELED") + "</span>" +
    "<h2>" + escapeHtml(story.title) + "</h2>" +
    '<p class="verdict">' + escapeHtml(story.verdict || "") + "</p>" +
    "<p>" + escapeHtml(story.summary || "") + "</p>" +
    (details ? "<ul>" + details + "</ul>" : "") +
    (sources ? '<h3>Sources</h3><ul class="sources">' + sources + "</ul>" : "") +
    "</article>";
}

function lifeArticle(story, db) {
  const person = db.byId.get(story.person);
  if (!person || person.living) return "";
  const pic = portraitFor(portraits, person);
  const photo = pic
    ? '<figure class="story-photo"><a href="' + personHref(person.id) + '"><img src="' + escapeHtml(pic.thumb) + '" alt="' + escapeHtml((pic.label || "Picture") + " for " + person.name) + '" loading="lazy" width="320" height="320"></a><figcaption>' + escapeHtml(pic.label || "") + "</figcaption></figure>"
    : "";
  const paragraphs = (story.paragraphs && story.paragraphs.length ? story.paragraphs : [story.summary || ""]).map((p) => "<p>" + escapeHtml(p) + "</p>").join("");
  const sources = (story.sources || []).map(sourceItem).join("");
  const years = lifespan(person);
  return '<article class="story story-life" id="' + escapeHtml(story.id) + '">' +
    '<span class="badge ' + confidenceClass(story.confidence) + '">' + escapeHtml(story.confidence || "UNLABELED") + "</span>" +
    "<h2>" + escapeHtml(story.title) + "</h2>" +
    photo +
    '<p class="verdict">' + escapeHtml(story.verdict || "") + "</p>" +
    paragraphs +
    '<p class="story-person"><a href="' + personHref(person.id) + '">Open the full record for ' + escapeHtml(person.name) + (years ? " (" + escapeHtml(years) + ")" : "") + "</a></p>" +
    (sources ? '<details class="story-sources"><summary>Sources</summary><ul class="sources">' + sources + "</ul></details>" : "") +
    "</article>";
}

function tocList(list) {
  return '<ul class="toc">' + list.map((s) => '<li><a href="#' + escapeHtml(s.id) + '">' + escapeHtml(s.title) + "</a></li>").join("") + "</ul>";
}

Promise.all([loadDatabase(), loadPortraits()])
  .then(([db, pics]) => {
    portraits = pics;
    const lives = db.stories.filter((s) => s.kind === "life" && db.byId.get(s.person) && !db.byId.get(s.person).living);
    const family = db.stories.filter((s) => s.kind !== "life");
    const great = lives.filter((s) => s.group === "great");
    const earlier = lives.filter((s) => s.group !== "great");
    content.innerHTML = '<p class="kicker">Checked against the records</p>' +
      "<h1>Family stories</h1>" +
      "<p>Short life stories of the great-grandparents and other ancestors, written only from the records on this site, followed by stories the family has told.</p>" +
      '<div class="stories-jump">' +
      (great.length ? '<a class="chip-btn" href="#great-grandparents">The four great-grandparents</a>' : "") +
      (earlier.length ? '<a class="chip-btn" href="#earlier-ancestors">Earlier ancestors</a>' : "") +
      '<a class="chip-btn" href="#family-stories">Stories the family told</a></div>' +
      (great.length ? '<section class="story-group" id="great-grandparents"><h2>The four great-grandparents</h2>' + tocList(great) + great.map((s) => lifeArticle(s, db)).join("") + "</section>" : "") +
      (earlier.length ? '<section class="story-group" id="earlier-ancestors"><h2>Earlier ancestors</h2>' + tocList(earlier) + earlier.map((s) => lifeArticle(s, db)).join("") + "</section>" : "") +
      '<section class="story-group" id="family-stories"><h2>Stories the family told</h2>' +
      "<p>These are stories the family has told. Each one was compared with the records in hand. A story can be dear and still be unsupported. That is written down here, not smoothed over.</p>" +
      tocList(family) + family.map(storyArticle).join("") + "</section>" +
      '<p class="site-foot">The same confidence badges are used on person pages. <a href="sources.html#badges">How to read them</a>.</p>';
    const hashId = window.location.hash.replace(/^#/, "");
    if (hashId) document.getElementById(hashId)?.scrollIntoView();
  })
  .catch((error) => {
    content.innerHTML = '<p class="load-error">' + escapeHtml(error.message) + " Open the site through a web server (or GitHub Pages), not as a file on disk.</p>";
  });
