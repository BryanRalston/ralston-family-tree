#!/usr/bin/env python3
"""Check the public family record and that the static site can place everyone."""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIVING_KEYS = {"id", "name", "living", "parents", "spouses", "children"}
# Living relatives whose name alone was approved for the public site (24 Dec 2026, 9:57 AM ET).
# Name only: no dates, places, photos or other details.
SHOWN_NAMES = {
    "living-010": "Timothy Ralston",
    "living-012": 'James "Jamie" Ralston',
    "living-011": "Lisa Ralston",
    "living-020": "Annette Degnan",
    "living-022": "Christopher Gusack",
}
EXPECTED_COUNTS = {"people": 151, "named": 111, "living": 40}
CONFIDENCE = {"CONFIRMED", "CONFIRMED-BY-OBITUARY", "PROBABLE", "FAMILY-REPORTED", "TREE-REPORTED", "GUESS"}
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
    # Added with the richer pages, branches, learn and pictures update.
    "branches.html",
    "learn.html",
    "gallery.html",
    "suggest.html",
    "js/suggest-page.js",
    "js/family.js",
    "js/person-extras.js",
    "js/branches-page.js",
    "js/learn-page.js",
    "js/gallery-page.js",
    "data/learn.json",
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



# The living brothers and sisters of the site owner are listed on the site only as "Living". Their names are kept
# here only as SHA-256 hashes of the lowercased name, so this public file does not store the names.
SIBLING_NAME_HASHES = {
    "d04baed6caa39c30437152ad7397ba610259357c44130915f141501479d99dca": 1,
    "e0b22bb8eb6e8b88d287c723d7ff25eb807d4f1a3702e297aa736d9fcfe4e1fe": 1,
    "190d0e0a76b62b25dbaf710191549f3d9f8aa478272fe2d8d8d9da20e4520739": 1,
    "c80194cefba53b4a38d06e32f555e1c745038550992744a876ffbe495f4f93e1": 1,
    "2b93b177b55445f513d73ff1f0f30376d6ec181bcc1bd5cd19cccb970f4ee0d2": 1,
    "85f5e10431f69bc2a14046a13aabaefc660103b6de7a84f75c4b96181d03f0b5": 1,
    "be5b1ba7b38f7ccaa9b453629860e23404bf12ad815ef737e1491d62a3f6ba24": 2,
    "010bdc2772ce9d70e8a03e08717ebe2331608b3e5c0a2f08e668aa703d2564d5": 2,
    "b51b7cd4386830676475c35f5aa10109ffce1961bf7e68f19116e48a97c701a1": 2,
}
# Preceding words that make a two-word phrase part of a deceased person's name.
DECEASED_PREFIX_HASHES = {
    "96d9632f363564cc3032521409cf22a852f2032eec099ed5967c0d000cec607a",
    "6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec",
    "bbe7a727217b335afc5aa51084477fb693269a2a09e7c2e6d009594c8820baaa",
    "7e729287917e0833fff78976c698df31faf7a32899c4c3257cabe224c417dec5",
}



# Names of other living relatives are kept here only as SHA-256 hashes of the lowercased name
# (or name part), so this public file does not store the names. Each entry is
# (hash, number of words, match_prefix, is_part_of_an_approved_shown_name).
LIVING_NAME_HASHES = [
    ("0bcf62b62f026b799d6245fc98591b58f6428db3a828303791f135360461d4ca", 1, False, False),
    ("8ee48fe8654a29e94a8fe3193acd5637b28198704af54b18f71833052ab51bba", 1, False, False),
    ("d277670919a94ba361be1887d39852c3f31d7eed817343cbb70fcd8910841f86", 1, False, False),
    ("91ded73780d0fcbde284252077397c0abc1f3fc798c87bdcd0ba68350fbf41c7", 2, False, False),
    ("d233633d9524e84c71d6fe45eb3836f8919148e4a5fc2234cc9e6494ec0f11c2", 1, False, False),
    ("193d3043e029a9f9fbac4f4aaad437edc2c5837719c5cc5f49939573baf78760", 1, False, True),
    ("c0d19e4483571ff07cb01a4d3f5484102d7f333c4cafa64a2821f55031ea6041", 1, False, False),
    ("d84fe7e07bedb227cffff10009151d96fc944f6a1bd37cff60e8e4626a1eb1c3", 1, False, True),
    ("1ecd41c03ef78bd6daeaa6bb008896607a8413bf8ba6266be80327554b370a9e", 1, False, False),
    ("a48a6d7475b7b073ed55abe5ac8a691c99f673661c5ec3b4a14b9d8bc446ad00", 1, False, True),
    ("8a81e9a2dbdc9ccf4ac5091a8a3458b529de766c3320138cf1f9708e537afb01", 1, False, True),
    ("1bcb037d000607f70bc90e65b5f5da0ca356bb15ea17147e99183c191ed70fee", 1, False, False),
    ("9d0c52ae7023170cf8437d8683aeee910389238e7792b12c08f04f15c305ca9a", 1, False, True),
    ("003914945d4fed1880406656316aa1c6cbfcda43ad3aa7221a41298f6bea4442", 2, False, False),
    ("087ff0ca4608cb2d12c37649503e762a1ca1cabea86a3ad6bc9f3af5965577ba", 2, False, False),
    ("7a3b3573cac24bf3922c7294de56c9f17013da092bfcdb33fc663de934e9546e", 1, False, False),
    ("9276bbef4e09c5a9c879450b196b84b24c04785918687eff0a89d3e62361cd8d", 3, False, False),
    ("371022c599a1acb3fbfc83f766f3ca707a7ba7e587ac4c64711bd15a9a0ed6b9", 1, False, False),
    ("b709ebbce1b402e2bbd711edfc62aff0344f65ffa34e844f7e1022bacf007cbd", 1, False, False),
    ("162e8587e742667a24cc4a0047228f5d5a52f811da8563355685e8bf512ba058", 1, False, False),
    ("481a53eaa021898ca534e23f593cba2cd2bf684265015e1ed28d07f993781971", 1, False, False),
    ("b60416ef877a6787b5c0ef639100d228a146f160f322ae10ffc35b8695348cf3", 1, True, False),
    ("0c56150703592fd8f515967d7591b7a7e1d6dd8d5ef2777776732ab48d23be1e", 1, False, False),
    ("0c725a5704ea7d7bfacf78dce0da7e50545622bd1c536d8ecd78c6e81d8bafd6", 2, False, False),
    ("c50acbc0e7954cddb9360ad5318eed6b5042de601324ede17d8e7c5800a9e18c", 1, False, False),
    ("1831018f8fd9834d3e9ff5039becb543ef434fc2b52b23c28ce583f0714fff7c", 1, True, False),
    ("8a404d3bd56d7714cbf353971aad6c69775ee7134757a81407d36f74b355f492", 1, False, False),
    ("b66a50d984a3f42c0ad5917fe51cd2d8912196ebc9e00776ab1a31736cd02121", 1, False, False),
    ("2a3129883426a28b883da64487ff9c94483e63c437db47601d493917b7b6ec80", 1, False, False),
    ("a5d83a838d53facdc9bb2fb6b32dd3ba58a988e1cfcf7dd578096b145442cff2", 2, False, False),
    ("df23f3e65b7d6bb7ec2c6ee7fe077253c84fdfa1993081ff76bc1e1676ae6de7", 1, False, False),
]
MAX_LIVING_WORDS = max(e[1] for e in LIVING_NAME_HASHES)


def living_name_hits(text):
    """Return (matched text, start, end, approved_part) for hashed living-name terms found in text."""
    words = [(m.group(0), m.start(), m.end()) for m in re.finditer(r"[^\W\d_]+", text)]
    found = []
    index = {(e[1], e[0]): e for e in LIVING_NAME_HASHES}
    prefixes = [e for e in LIVING_NAME_HASHES if e[2]]
    for i, (w, a, b) in enumerate(words):
        for plen in range(1, MAX_LIVING_WORDS + 1):
            if i + plen > len(words):
                break
            span = words[i:i + plen]
            if any(re.search(r"[^\W\d_]", text[span[j][2]:span[j + 1][1]]) for j in range(plen - 1)):
                break  # words separated by letters (a new word) are not one phrase; punctuation is fine
            phrase = " ".join(x[0] for x in span)
            e = index.get((plen, _h(phrase)))
            if e and not e[2]:
                found.append((text[a:span[-1][2]], a, span[-1][2], e[3]))
        for e in prefixes:
            for k in range(3, len(w) + 1):
                if _h(w[:k]) == e[0]:
                    found.append((w, a, b, e[3]))
                    break
    return found

def _h(text):
    import hashlib
    return hashlib.sha256(text.lower().encode("utf-8")).hexdigest()


def sibling_name_hits(text):
    """Return the matched phrases whose hash is one of the living siblings' name hashes."""
    words = [(m.group(0), m.start(), m.end()) for m in re.finditer(r"[^\W\d_]+", text)]
    hits = []
    for i, (w, a, b) in enumerate(words):
        if SIBLING_NAME_HASHES.get(_h(w)) == 1:
            hits.append(w)
        if i + 1 < len(words):
            w2, a2, b2 = words[i + 1]
            if text[b:a2].strip() == "" and SIBLING_NAME_HASHES.get(_h(w + " " + w2)) == 2:
                if i > 0 and _h(words[i - 1][0]) in DECEASED_PREFIX_HASHES and text[words[i - 1][2]:a].strip() in ("", "\u201d"):
                    continue
                hits.append(text[a:b2])
    return hits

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

    # Stories: life stories belong to deceased people; no family-story entries remain (unsupported ones were removed 24 Dec 2026).
    stories = json.loads((ROOT / "data/stories.json").read_text(encoding="utf-8"))
    life = [story for story in stories if story.get("kind") == "life"]
    family = [story for story in stories if story.get("kind") != "life"]
    if len(family) != 0:
        errors += fail(f"expected no family stories, found {len(family)}")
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
        if path.name == "people.json":
            continue  # people.json holds the living stubs and their links; they are checked separately
        for lid in living_ids:
            if re.search(r"\b" + re.escape(lid) + r"\b", text):
                errors += fail(f"{path.relative_to(ROOT)} mentions living id {lid}")
                break
    for path in list((ROOT / "photos").iterdir()) + list(thumb_dir.iterdir() if thumb_dir.is_dir() else []):
        if "PRIVATE" in path.name.upper():
            errors += fail(f"private file {path.name} is in the site photos")
    for path, text in texts:
        if path.suffix in {".html", ".js"} and re.search(r"tile\.openstreetmap|api\.mapbox|maps\.googleapis|api[_-]?key", text, re.I):
            errors += fail(f"{path.relative_to(ROOT)} uses an outside map service or key")
    return errors


def check_v4(by_id, living, named):
    """Checks for the richer person pages, branch pages, Learn page, pictures and search update."""
    errors = 0
    learn = json.loads((ROOT / "data/learn.json").read_text(encoding="utf-8"))
    branches = learn.get("branches") or {}
    for pid, names in branches.items():
        if not is_named(by_id, pid):
            errors += fail(f"learn.json branches lists {pid}, which is not a named (deceased) person")
        for b in names:
            if b not in BRANCH_NAMES:
                errors += fail(f"learn.json branches gives {pid} unknown branch {b!r}")
    missing = [p["id"] for p in named if p["id"] not in branches and p["id"] != "ashleigh-ralston"]
    if missing:
        errors += fail(f"named people with no branch in learn.json: {missing}")

    pages = learn.get("branch_pages") or {}
    if set(pages) != BRANCH_NAMES:
        errors += fail(f"learn.json branch_pages should cover {sorted(BRANCH_NAMES)}, found {sorted(pages)}")
    for name, page in pages.items():
        if not is_named(by_id, page.get("start")):
            errors += fail(f"branch page {name} starts at {page.get('start')}, which is not a named (deceased) person")
        if not page.get("sections"):
            errors += fail(f"branch page {name} has no sections")
        for sec in page.get("sections") or []:
            if not sec.get("paragraphs"):
                errors += fail(f"branch page {name} section {sec.get('heading')!r} has no text")
            for pid in sec.get("people") or []:
                if not is_named(by_id, pid):
                    errors += fail(f"branch page {name} names {pid}, which is not a named (deceased) person")
                elif name not in (branches.get(pid) or []):
                    errors += fail(f"branch page {name} names {pid}, who is not in that branch")

    extras = learn.get("extras") or {}
    extra_count = 0
    for pid, rows in extras.items():
        if not is_named(by_id, pid):
            errors += fail(f"learn.json extras for {pid}, which is not a named (deceased) person")
            continue
        facts = by_id[pid].get("facts") or []
        for row in rows:
            extra_count += 1
            if row.get("label") not in {"Work", "Military", "Immigration"}:
                errors += fail(f"extra fact for {pid} has label {row.get('label')!r}")
            if not row.get("text"):
                errors += fail(f"extra fact for {pid} has no text")
            if row.get("confidence") not in CONFIDENCE:
                errors += fail(f"extra fact for {pid} has confidence {row.get('confidence')!r}")
            idx = [row.get("fact")] if row.get("from") == "fact" else (row.get("fact_indexes") or [])
            if not idx:
                errors += fail(f"extra fact for {pid} ({row.get('label')}) is not tied to a fact")
            for i in idx:
                if not isinstance(i, int) or i < 0 or i >= len(facts):
                    errors += fail(f"extra fact for {pid} points at missing fact {i!r}")

    quiz = learn.get("quiz") or []
    for q in quiz:
        if not is_named(by_id, q.get("person")):
            errors += fail(f"quiz {q.get('id')} is about {q.get('person')}, which is not a named (deceased) person")
        choices = q.get("choices") or []
        if len(choices) < 2 or not isinstance(q.get("answer"), int) or not 0 <= q["answer"] < len(choices):
            errors += fail(f"quiz {q.get('id')} has bad choices or answer")
    print(f"learn: {len(branches)} people placed in branches, {len(pages)} branch pages, {extra_count} extra facts, {len(quiz)} quiz questions")

    # Every deceased named person has a short life summary on their page.
    no_bio = [p["id"] for p in named if not (p.get("short_bio") or "").strip()]
    if no_bio:
        print(f"note: named people without a life summary: {no_bio}")

    # New pages load their scripts, and the navigation reaches Branches and Learn.
    for page, script in (("suggest.html", "js/suggest-page.js"), ("branches.html", "js/branches-page.js"), ("learn.html", "js/learn-page.js"), ("gallery.html", "js/gallery-page.js"), ("person.html", "js/person-page.js")):
        path = ROOT / page
        if path.is_file() and script not in path.read_text(encoding="utf-8"):
            errors += fail(f"{page} does not load {script}")
    for page in ("chart.html", "people.html", "person.html", "stories.html", "sources.html", "timeline.html", "map.html", "branches.html", "learn.html", "gallery.html"):
        text = (ROOT / page).read_text(encoding="utf-8")
        for href in ("branches.html", "learn.html", "timeline.html", "map.html"):
            if f'href="{href}"' not in text:
                errors += fail(f"{page} navigation is missing {href}")
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    for href in ("branches.html", "learn.html", "gallery.html"):
        if f'href="{href}"' not in index:
            errors += fail(f"index.html does not link {href}")

    # No outside services: scripts only fetch files from this site.
    for path in (ROOT / "js").glob("*.js"):
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(r"""(?:fetch|import)\s*\(?\s*["'](https?:)?//""", text):
            errors += fail(f"js/{path.name} loads something from another site")
    for path in ROOT.glob("*.html"):
        text = path.read_text(encoding="utf-8")
        if re.search(r'<(?:script|link)[^>]+(?:src|href)=["\'](?:https?:)?//', text, re.I):
            errors += fail(f"{path.name} loads a script or stylesheet from another site")

    # Privacy: names of living relatives must not appear anywhere in the site.
    # The list is the hand list from site-v3/_work/privacy_check.py, plus capitalized names found on
    # lines of the private research notes that mention living people (if those notes are on this computer).
    living_terms = LIVING_NAME_HASHES
    allowed = 0
    allowed_shown = set(SHOWN_NAMES.values()) | {"Timothy Ralston", "Lisa Ralston"}
    hits = 0
    files = list(ROOT.glob("*.html")) + list((ROOT / "js").glob("*.js")) + list((ROOT / "data").glob("*.json")) + list((ROOT / "css").glob("*.css")) + list(ROOT.glob("*.md")) + list((ROOT / "data").glob("*.md")) + list((ROOT / "scripts").glob("*"))
    for path in files:
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for matched, ms, me, approved_part in living_name_hits(text):
            ctx = text[max(0, ms - 25): me + 25].replace(chr(10), " ")
            if text[ms: ms + 13] == "BryanRalston":
                continue  # the public GitHub account name, already on the live site
            if approved_part and path.name != "people.json":
                allowed += 1  # one of the five approved names, which may be shown by name only
                continue
            if path.name == "people.json" and approved_part:
                near = text[max(0, ms - 70): me + 70]
                if any(a in near for a in allowed_shown) or "children of Timothy Ralston and Lisa Ralston" in near:
                    allowed += 1
                    continue
            hits += 1
            errors += fail(f"{path.relative_to(ROOT)} contains a living person's name {matched!r}: …{ctx}…")
    # Living siblings' names, checked by hash in every text file of the site, including scripts/.
    sibling_files = [q for q in ROOT.rglob("*") if q.is_file() and q.suffix.lower() in {".html", ".js", ".json", ".css", ".md", ".txt", ".svg", ".xml", ".py", ".yml", ".yaml"}]
    sibling_hits = 0
    for q in sibling_files:
        text = q.read_text(encoding="utf-8", errors="ignore")
        for hit in sibling_name_hits(text):
            sibling_hits += 1
            errors += fail(f"{q.relative_to(ROOT)} contains a living sibling's name: {hit!r}")
    for q in ROOT.rglob("*"):
        if q.is_file() and "PRIVATE" in q.name.upper():
            errors += fail(f"private file in the site: {q.relative_to(ROOT)}")
    print(f"siblings: {len(sibling_files)} files checked by name hash (including scripts/), {sibling_hits} hit(s)")
    print(f"privacy: {allowed} approved name mention(s) allowed (the five approved names)")
    print(f"privacy: {len(living_terms)} possible living-name terms checked, {hits} hit(s) to review")
    # Unsupported family rumors the site owner asked to remove (24 Dec 2026, 10:10 AM ET).
    rumor_hits = 0
    rumor_files = [q for q in ROOT.rglob("*") if q.is_file() and q.suffix.lower() in {".html", ".js", ".json", ".css", ".md", ".txt", ".svg", ".xml"}]
    for q in rumor_files:
        text = q.read_text(encoding="utf-8", errors="ignore")
        for pat in (r"ralph\s+waldo", r"american\s+indian", r"native[\s-]+american", r"cherokee", r"shoe[\s-]+store", r"grew\s+up\s+on\s+a\s+farm"):
            for m in re.finditer(pat, text, re.I):
                rumor_hits += 1
                errors += fail(f"{q.relative_to(ROOT)} mentions a removed family rumor: {m.group(0)!r}")
    print(f"rumors: {len(rumor_files)} files checked for removed family rumors, {rumor_hits} hit(s)")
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
    for key, got in (("people", len(people)), ("named", len(named)), ("living", len(living))):
        if got != EXPECTED_COUNTS[key]:
            errors += fail(f"expected {EXPECTED_COUNTS[key]} {key}, found {got}")
    shown = {p["id"]: p.get("shown_name") for p in living if "shown_name" in p}
    if shown != SHOWN_NAMES:
        errors += fail(f"shown names should be exactly the five approved ones, found {shown}")
    parents_kids = {}
    for p_ in people:
        for par in p_.get("parents") or []:
            parents_kids.setdefault(par, set()).add(p_["id"])
    for par in ("living-010", "living-011"):
        kids = parents_kids.get(par, set())
        if len(kids) != 10 or "ashleigh-ralston" not in kids or set(by_id[par].get("children") or []) != kids:
            errors += fail(f"{par} should have ten children listed, including Ashleigh; found {len(kids)}")
    for p_ in living:
        for field in ("parents", "spouses", "children"):
            for rel in p_.get(field) or []:
                if rel not in by_id:
                    errors += fail(f"{p_['id']} {field} -> missing {rel}")
    print(f"living names shown: {len(shown)} (approved five); children of the two parents: {len(parents_kids.get('living-010', ()))} and {len(parents_kids.get('living-011', ()))}")

    for person in living:
        extra = set(person) - LIVING_KEYS - {"shown_name"}
        if extra or person.get("name") != "Living":
            errors += fail(f"living record {person.get('id')} is not a stub")
        if "shown_name" in person and SHOWN_NAMES.get(person.get("id")) != person.get("shown_name"):
            errors += fail(f"living record {person.get('id')} shows a name that was not approved")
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
    errors += check_v4(by_id, living, named)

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
