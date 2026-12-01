#!/usr/bin/env python3
"""Check the public family record and that the static site can place everyone."""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIVING_KEYS = {"id", "name", "living", "parents", "spouses", "children"}
CONFIDENCE = {"CONFIRMED", "FAMILY-REPORTED", "TREE-REPORTED", "GUESS"}
REQUIRED = [
    "index.html",
    "chart.html",
    "person.html",
    "people.html",
    "stories.html",
    "sources.html",
    "404.html",
    "css/site.css",
    "css/start.css",
    "js/data.js",
    "js/layout.js",
    "js/tree-page.js",
    "js/start-page.js",
    "js/format.js",
    "js/person-page.js",
    "js/search.js",
    "data/people.json",
    "data/stories.json",
    "data/README.md",
    ".nojekyll",
    ".github/workflows/pages.yml",
]
ANCHORS = [
    "samuel-ralston-elder",
    "emery-ellsworth-ralston",
    "john-j-ralston-sr",
    "ashleigh-ralston",
]


def fail(message):
    print(f"FAIL {message}")
    return 1


def main():
    errors = 0
    for relative in REQUIRED:
        if not (ROOT / relative).is_file():
            errors += fail(f"missing {relative}")

    people = json.loads((ROOT / "data/people.json").read_text(encoding="utf-8"))
    stories = json.loads((ROOT / "data/stories.json").read_text(encoding="utf-8"))
    if not isinstance(people, list) or not isinstance(stories, list):
        return fail("people.json and stories.json must be arrays")

    by_id = {}
    living = []
    named = []
    for person in people:
        pid = person.get("id")
        if not pid or pid in by_id:
            errors += fail(f"bad or duplicate id {pid!r}")
            continue
        by_id[pid] = person
        if person.get("living") is True:
            living.append(person)
        elif person.get("living") is False:
            named.append(person)
        else:
            errors += fail(f"{pid} has no living flag")

    # Counts grow as research continues; only guard against an empty or truncated data file.
    if len(people) < 100:
        errors += fail(f"expected at least 100 people, found {len(people)}")
    if not living or not named:
        errors += fail(f"expected named and living people, found {len(named)} and {len(living)}")
    if len(stories) < 1:
        errors += fail(f"expected at least 1 story, found {len(stories)}")
    print(f"counts: {len(people)} people, {len(named)} named, {len(living)} living, {len(stories)} stories")

    for person in living:
        extra = set(person) - LIVING_KEYS
        if extra or person.get("name") != "Living":
            errors += fail(f"living record {person.get('id')} is not a stub")
        for field in ("parents", "spouses", "children"):
            if field in person and not isinstance(person[field], list):
                errors += fail(f"{person['id']} {field} is not a list")

    photo_dir = ROOT / "photos"
    seen_photos = set()
    for person in named:
        if person.get("name") == "Living":
            errors += fail(f"named record {person['id']} is labeled Living")
        for fact in person.get("facts") or []:
            if fact.get("confidence") not in CONFIDENCE:
                errors += fail(f"{person['id']} has confidence {fact.get('confidence')!r}")
            for source in fact.get("sources") or []:
                if "title" not in source:
                    errors += fail(f"{person['id']} source missing a title")
        for photo in person.get("photos") or []:
            filename = photo.get("filename")
            seen_photos.add(filename)
            if not filename or not (photo_dir / filename).is_file():
                errors += fail(f"missing photo {filename} for {person['id']}")
        for field in ("parents", "spouses", "children"):
            for relative in person.get(field) or []:
                if relative not in by_id:
                    errors += fail(f"{person['id']} {field} -> missing {relative}")

    on_disk = {path.name for path in photo_dir.iterdir() if path.is_file()}
    if on_disk != seen_photos:
        errors += fail(f"photo files and references differ: {sorted(on_disk ^ seen_photos)}")

    for story in stories:
        for key in ("id", "title", "verdict", "summary"):
            if not story.get(key):
                errors += fail(f"story missing {key}")

    for anchor in ANCHORS:
        if anchor not in by_id or by_id[anchor].get("living"):
            errors += fail(f"anchor {anchor} is not a named person")

    # The Start page's four branch cards must point at named (deceased) people.
    start_js = (ROOT / "js/start-page.js").read_text(encoding="utf-8")
    branch_ids = re.findall(r'\{\s*id:\s*"([^"]+)"', start_js)
    if len(branch_ids) != 4:
        errors += fail(f"expected 4 Start page branches, found {len(branch_ids)}")
    for bid in branch_ids:
        if bid not in by_id or by_id[bid].get("living"):
            errors += fail(f"Start page branch {bid} is not a named person")

    # FamilySearch links must be labeled so a visitor is not surprised by a sign-in prompt.
    format_js = (ROOT / "js/format.js").read_text(encoding="utf-8")
    if "free account needed to view" not in format_js or "function sourceLinkText" not in format_js:
        errors += fail("js/format.js must label FamilySearch links as needing a free account")
    for script_name in ("js/start-page.js", "js/person-page.js"):
        text = (ROOT / script_name).read_text(encoding="utf-8")
        if "sourceLinkText" not in text or "imagesForFact" not in text:
            errors += fail(f"{script_name} must show saved record pictures and labeled FamilySearch links")
    start_html = (ROOT / "index.html").read_text(encoding="utf-8")
    sources_html = (ROOT / "sources.html").read_text(encoding="utf-8")
    if "free account" not in start_html:
        errors += fail("index.html footer must mention the FamilySearch free-account note")
    if 'id="familysearch"' not in sources_html:
        errors += fail("sources.html must explain FamilySearch sign-in")

    # Pages and scripts must not bake in a living person's id.
    for page in list(ROOT.glob("*.html")) + list((ROOT / "js").glob("*.js")):
        text = page.read_text(encoding="utf-8")
        if re.search(r"living-\d", text):
            errors += fail(f"{page.relative_to(ROOT)} contains a living id")

    layout = subprocess.run(
        ["node", "--input-type=module"],
        input="""
import { readFileSync } from 'fs';
import { layoutForest, CARD_W, CARD_H } from './js/layout.js';
const people = JSON.parse(readFileSync('./data/people.json','utf8'));
const layout = layoutForest(people);
const ids = Object.keys(layout.positions);
if (ids.length !== people.length) {
  console.error('placed ' + ids.length);
  process.exit(1);
}
const entries = Object.entries(layout.positions);
for (let i = 0; i < entries.length; i++) {
  for (let j = i + 1; j < entries.length; j++) {
    const a = entries[i][1];
    const b = entries[j][1];
    const overlap = a.x < b.x + CARD_W - 1 && b.x < a.x + CARD_W - 1
      && a.y < b.y + CARD_H - 1 && b.y < a.y + CARD_H - 1;
    if (overlap) {
      console.error('overlap', entries[i][0], entries[j][0]);
      process.exit(1);
    }
  }
}
const linked = new Set();
for (const link of [...layout.childLinks, ...layout.crossLinks]) {
  linked.add(link.child + '|' + link.parents.slice().sort().join('|'));
}
for (const person of people) {
  const parents = person.parents || [];
  if (parents.length === 2) {
    const key = person.id + '|' + parents.slice().sort().join('|');
    if (!linked.has(key)) {
      console.error('unlinked child', person.id);
      process.exit(1);
    }
  }
}
console.log('layout ok', Math.round(layout.width), 'x', Math.round(layout.height));
""",
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=False,
    )
    if layout.returncode != 0:
        errors += fail(layout.stdout + layout.stderr)
    else:
        print(layout.stdout.strip())

    if errors:
        print(f"{errors} problem(s)")
        return 1
    print(f"ok {len(named)} named, {len(living)} living, {len(seen_photos)} photos, {len(stories)} stories")
    return 0


if __name__ == "__main__":
    sys.exit(main())
