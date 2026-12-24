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
    # Added with the photos, timeline, map and life stories update.
    "timeline.html",
    "map.html",
    "js/portraits.js",
    "js/timeline-page.js",
    "js/map-page.js",
    "js/stories-page.js",
    "js/people-page.js",
    "data/portraits.json",
    "data/timeline.json",
    "data/places.json",
    "img/basemap.svg",
    "photos/thumbs",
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


BRANCH_NAMES = {"Ralston", "Barrett", "Gusack", "Schaefer"}
EVENT_KINDS = {"birth", "marriage", "death", "move"}
PLACE_KINDS = {"birth", "marriage", "death", "burial"}
PORTRAIT_KINDS = {"portrait", "headstone", "memorial", "keepsake", "record"}


def is_named(by_id, pid):
    person = by_id.get(pid)
    return bool(person) and person.get("living") is False


def check_new_features(by_id, living, named, seen_photos):
    """Checks for the photos, timeline, map and life stories update."""
    errors = 0

    # Photos on the people: one chosen picture per person, from that person's own saved photos.
    portraits = json.loads((ROOT / "data/portraits.json").read_text(encoding="utf-8"))
    people_portraits = portraits.get("people") or {}
    thumbs_used = set()
    for pid, entry in people_portraits.items():
        if not is_named(by_id, pid):
            errors += fail(f"portrait for {pid}, which is not a named (deceased) person")
            continue
        own = {photo.get("filename") for photo in by_id[pid].get("photos") or []}
        if entry.get("file") not in own:
            errors += fail(f"portrait {entry.get('file')} is not one of {pid}'s saved photos")
        if entry.get("kind") not in PORTRAIT_KINDS:
            errors += fail(f"portrait for {pid} has unknown kind {entry.get('kind')!r}")
        thumb = entry.get("thumb") or ""
        if not thumb.startswith("photos/thumbs/") or not (ROOT / thumb).is_file():
            errors += fail(f"missing thumbnail {thumb!r} for {pid}")
        else:
            thumbs_used.add(Path(thumb).name)
    thumb_dir = ROOT / "photos/thumbs"
    if thumb_dir.is_dir():
        extra = {path.name for path in thumb_dir.iterdir() if path.is_file()} - thumbs_used
        if extra:
            errors += fail(f"thumbnails not used by portraits.json: {sorted(extra)}")
    print(f"portraits: {len(people_portraits)} people with a picture")

    # Timeline: every entry names only deceased people and carries a year.
    timeline = json.loads((ROOT / "data/timeline.json").read_text(encoding="utf-8"))
    entries = timeline.get("entries") or []
    for entry in entries:
        label = entry.get("text") or entry.get("id")
        if entry.get("kind") not in EVENT_KINDS:
            errors += fail(f"timeline entry {label!r} has kind {entry.get('kind')!r}")
        if not isinstance(entry.get("year"), int):
            errors += fail(f"timeline entry {label!r} has no year")
        if entry.get("confidence") not in CONFIDENCE | {None}:
            errors += fail(f"timeline entry {label!r} has confidence {entry.get('confidence')!r}")
        ids = entry.get("people") or []
        if not ids:
            errors += fail(f"timeline entry {label!r} names nobody")
        for pid in ids:
            if not is_named(by_id, pid):
                errors += fail(f"timeline entry {label!r} names {pid}, which is not a named (deceased) person")
        for branch in entry.get("branches") or []:
            if branch not in BRANCH_NAMES:
                errors += fail(f"timeline entry {label!r} has unknown branch {branch!r}")
    for marker in timeline.get("world") or []:
        if not isinstance(marker.get("year"), int) or not marker.get("text"):
            errors += fail(f"world marker {marker!r} is incomplete")
    print(f"timeline: {len(entries)} family events, {len(timeline.get('world') or [])} history markers")

    # Map: every place has coordinates, and every event names a deceased person.
    places = json.loads((ROOT / "data/places.json").read_text(encoding="utf-8"))
    place_list = places.get("places") or []
    event_count = 0
    for place in place_list:
        name = place.get("name")
        lon, lat = place.get("lon"), place.get("lat")
        if not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
            errors += fail(f"place {name!r} has no coordinates")
        elif not (-100 <= lon <= 26 and 23 <= lat <= 61):
            errors += fail(f"place {name!r} is outside the map")
        for event in place.get("events") or []:
            event_count += 1
            if event.get("kind") not in PLACE_KINDS:
                errors += fail(f"place {name!r} has event kind {event.get('kind')!r}")
            if not is_named(by_id, event.get("person")):
                errors += fail(f"place {name!r} names {event.get('person')}, which is not a named (deceased) person")
            for branch in event.get("branches") or []:
                if branch not in BRANCH_NAMES:
                    errors += fail(f"place {name!r} has unknown branch {branch!r}")
    basemap = ROOT / "img/basemap.svg"
    if basemap.is_file() and "<svg" not in basemap.read_text(encoding="utf-8")[:2000]:
        errors += fail("img/basemap.svg is not an SVG")
    print(f"map: {len(place_list)} places, {event_count} events")

    # Stories: life stories belong to deceased people; the four family stories stay.
    stories = json.loads((ROOT / "data/stories.json").read_text(encoding="utf-8"))
    life = [story for story in stories if story.get("kind") == "life"]
    family = [story for story in stories if story.get("kind") != "life"]
    if len(family) < 4:
        errors += fail(f"expected the 4 family stories, found {len(family)}")
    for story in life:
        if not is_named(by_id, story.get("person")):
            errors += fail(f"life story {story.get('id')} is about {story.get('person')}, which is not a named (deceased) person")
        if not story.get("paragraphs"):
            errors += fail(f"life story {story.get('id')} has no paragraphs")
        if story.get("confidence") not in CONFIDENCE:
            errors += fail(f"life story {story.get('id')} has confidence {story.get('confidence')!r}")
        if story.get("group") not in {"great", "earlier"}:
            errors += fail(f"life story {story.get('id')} has group {story.get('group')!r}")
    print(f"stories: {len(life)} life stories, {len(family)} family stories")

    # New pages link the new scripts, and the navigation reaches Timeline and Map.
    for page, script in (("timeline.html", "js/timeline-page.js"), ("map.html", "js/map-page.js")):
        path = ROOT / page
        if path.is_file() and script not in path.read_text(encoding="utf-8"):
            errors += fail(f"{page} does not load {script}")
    for page in ("chart.html", "people.html", "person.html", "stories.html", "sources.html", "timeline.html", "map.html"):
        text = (ROOT / page).read_text(encoding="utf-8")
        if 'href="timeline.html"' not in text or 'href="map.html"' not in text:
            errors += fail(f"{page} navigation is missing Timeline or Map")
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    if 'href="timeline.html"' not in index or 'href="map.html"' not in index:
        errors += fail("index.html does not link Timeline and Map")

    # Privacy: no living id, no private file name, and no outside map service or API key.
    living_ids = {person["id"] for person in living}
    texts = []
    for pattern in ("*.html", "js/*.js", "data/*.json", "css/*.css"):
        for path in ROOT.glob(pattern):
            texts.append((path, path.read_text(encoding="utf-8")))
    for path, text in texts:
        if "PRIVATE" in text or "newborn" in text.lower():
            errors += fail(f"{path.relative_to(ROOT)} mentions a private photo")
        for lid in living_ids:
            if re.search(r"" + re.escape(lid) + r"", text):
                errors += fail(f"{path.relative_to(ROOT)} mentions living id {lid}")
                break
    for path in list((ROOT / "photos").iterdir()) + list(thumb_dir.iterdir() if thumb_dir.is_dir() else []):
        if "PRIVATE" in path.name.upper():
            errors += fail(f"private file {path.name} is in the site photos")
    for path, text in texts:
        if path.suffix in {".html", ".js"} and re.search(r"tile\.openstreetmap|api\.mapbox|maps\.googleapis|api[_-]?key", text, re.I):
            errors += fail(f"{path.relative_to(ROOT)} uses an outside map service or key")
    return errors


def main():
    errors = 0
    for relative in REQUIRED:
        if not (ROOT / relative).exists():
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

    errors += check_new_features(by_id, living, named, seen_photos)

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
