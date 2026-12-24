// Suggest information: sends each suggestion to the family's private requests sheet
// through a Google Apps Script web app. Nothing entered here is ever shown on the site automatically.
import { loadDatabase } from "./data.js";
import { escapeHtml, personHref } from "./format.js";

const $ = (id) => document.getElementById(id);

// The web app only adds rows to the private sheet; it never returns sheet contents.
const RECEIVER = "https://script.google.com/macros/s/AKfycbyFR2IvM7XdSUaTq4Ri-t96gtrF4UJi2tb33GJpfI9BpDBDeBvqr-uqljD3c_EHuPko/exec";
const THANKS = "Thank you! Your suggestion was sent. It will be checked before anything is added to the family tree.";
const FAILED = "Sorry, your suggestion could not be sent. Please try again later.";
const TIMEOUT_MS = 30000;

function livingChoice() {
  const c = document.querySelector('input[name="Is this person living?"]:checked');
  return c ? c.value : "No";
}

function typeChoice() {
  const c = document.querySelector('input[name="Request type"]:checked');
  return c ? c.value : "Add information";
}

function updateLiving() {
  const living = livingChoice() === "Yes";
  $("sg-living-note").hidden = !living;
  $("sg-relation-box").hidden = !living;
  $("sg-details-box").hidden = living;
  $("sg-details").disabled = living;
  $("sg-type-box").hidden = living;
  for (const r of document.querySelectorAll('input[name="Request type"]')) r.disabled = living;
}

// Build exactly the fields the receiver expects. For a living person, details and
// request type are never included, even if something was typed before switching.
function buildFields() {
  const living = livingChoice();
  const fields = new URLSearchParams();
  fields.set("person", $("sg-person").value.trim());
  fields.set("living", living);
  if (living === "Yes") {
    fields.set("relation", $("sg-relation").value.trim());
  } else {
    fields.set("type", typeChoice());
    fields.set("details", $("sg-details").value.trim());
  }
  fields.set("fromName", $("sg-from").value.trim());
  fields.set("fromRelation", $("sg-from-relation").value.trim());
  fields.set("website", "");
  return fields;
}

// POST as a "simple" request: URLSearchParams body, no custom headers, so the browser
// does not send a CORS preflight. Apps Script answers with a redirect that the browser follows.
// Returns true when the suggestion was accepted, false otherwise.
async function send(fields) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch(RECEIVER, { method: "POST", body: fields, redirect: "follow", signal: controller.signal });
    } catch (err) {
      return false; // network error or timeout: nothing is known to have arrived
    }
    // Apps Script sends Access-Control-Allow-Origin: *, so the JSON reply can be read
    // (checked in Chrome from the local preview). No second send is made, so a
    // suggestion can never be stored twice.
    let reply;
    try {
      reply = await res.json();
    } catch (err) {
      return false; // not the expected JSON reply (for example a Google error page)
    }
    return Boolean(reply && reply.ok === true);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const db = await loadDatabase();
  const named = db.named.slice().sort((a, b) => a.name.localeCompare(b.name, "en"));
  $("sg-people").innerHTML = named.map((p) => '<option value="' + escapeHtml(p.name) + '"></option>').join("");

  const params = new URLSearchParams(location.search);
  const pid = params.get("person");
  const person = pid ? db.byId.get(pid) : null;
  // Only a deceased, named person is pre-filled. Living people are never named from a link.
  if (person && !person.living) {
    $("sg-person").value = person.name;
  }
  const showLink = () => {
    const typed = $("sg-person").value.trim().toLowerCase();
    const match = named.find((p) => p.name.toLowerCase() === typed);
    const box = $("sg-person-link");
    if (match) {
      box.hidden = false;
      box.innerHTML = 'Page for this person: <a href="' + personHref(match.id) + '">' + escapeHtml(match.name) + "</a>";
    } else {
      box.hidden = true;
      box.innerHTML = "";
    }
  };
  $("sg-person").addEventListener("input", showLink);
  showLink();

  for (const r of document.querySelectorAll('input[name="Is this person living?"]')) r.addEventListener("change", updateLiving);
  updateLiving();

  let sending = false;
  $("suggest-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    const living = livingChoice() === "Yes";
    const name = $("sg-person").value.trim();
    const out = $("sg-result");
    out.classList.remove("is-ok", "is-error");
    if (!name) {
      out.textContent = "Please write which relative this is about.";
      $("sg-person").focus();
      return;
    }
    if (living && !$("sg-relation").value.trim()) {
      out.textContent = "Please write how this living person is related.";
      $("sg-relation").focus();
      return;
    }
    if (!living && !$("sg-details").value.trim()) {
      out.textContent = "Please write the information, question or correction.";
      $("sg-details").focus();
      return;
    }
    // Honeypot: only bots fill this hidden field. Pretend it worked and send nothing.
    if ($("sg-website").value.trim()) {
      $("suggest-form").reset();
      updateLiving();
      showLink();
      out.textContent = THANKS;
      out.classList.add("is-ok");
      return;
    }

    const fields = buildFields();
    const button = $("sg-submit");
    const label = button.textContent;
    sending = true;
    button.disabled = true;
    button.textContent = "Sending…";
    out.textContent = "Sending your suggestion…";
    let ok = false;
    try {
      ok = await send(fields);
    } finally {
      sending = false;
      button.disabled = false;
      button.textContent = label;
    }
    if (ok) {
      $("suggest-form").reset();
      updateLiving();
      showLink();
      out.textContent = THANKS;
      out.classList.add("is-ok");
    } else {
      out.textContent = FAILED;
      out.classList.add("is-error");
    }
  });
}

main().catch(() => {
  $("content").insertAdjacentHTML("afterbegin", '<p class="load-error">The list of relatives could not be loaded. You can still type a name.</p>');
});
