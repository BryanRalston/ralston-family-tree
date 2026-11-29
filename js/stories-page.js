import { loadDatabase } from "./data.js";
import { confidenceClass, escapeHtml, safeHttpUrl } from "./format.js";

const content = document.querySelector("#content");

function sourceItem(source) {
  const url = safeHttpUrl(source?.url);
  const title = escapeHtml(source?.title || url || "Source");
  if (!url) return `<li>${title}</li>`;
  return `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${title}</a></li>`;
}

function storyArticle(story) {
  const details = (story.details || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const sources = (story.sources || []).map(sourceItem).join("");
  return `<article class="story" id="${escapeHtml(story.id)}">
    <span class="badge ${confidenceClass(story.confidence)}">${escapeHtml(story.confidence || "UNLABELED")}</span>
    <h2>${escapeHtml(story.title)}</h2>
    <p class="verdict">${escapeHtml(story.verdict || "")}</p>
    <p>${escapeHtml(story.summary || "")}</p>
    ${details ? `<ul>${details}</ul>` : ""}
    ${sources ? `<h3>Sources</h3><ul class="sources">${sources}</ul>` : ""}
  </article>`;
}

loadDatabase()
  .then((db) => {
    const toc = db.stories
      .map((story) => `<li><a href="#${escapeHtml(story.id)}">${escapeHtml(story.title)}</a></li>`)
      .join("");
    content.innerHTML = `<p class="kicker">Checked against the records</p>
      <h1>Family stories</h1>
      <p>These are stories the family has told. Each one was compared with the records in hand. A story can be dear and still be unsupported. That is written down here, not smoothed over.</p>
      <ul class="toc">${toc}</ul>
      ${db.stories.map(storyArticle).join("")}
      <p class="site-foot">The same confidence badges are used on person pages. <a href="sources.html#badges">How to read them</a>.</p>`;
    const hashId = window.location.hash.replace(/^#/, "");
    if (hashId) document.getElementById(hashId)?.scrollIntoView();
  })
  .catch((error) => {
    content.innerHTML = `<p class="load-error">${escapeHtml(error.message)} Open the site through a web server (or GitHub Pages), not as a file on disk.</p>`;
  });
