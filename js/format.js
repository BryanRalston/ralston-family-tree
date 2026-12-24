const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const CONFIDENCE_CLASS = {
  CONFIRMED: "confirmed",
  "CONFIRMED-BY-OBITUARY": "confirmed",
  PROBABLE: "probable",
  "FAMILY-REPORTED": "family",
  "TREE-REPORTED": "tree",
  GUESS: "guess",
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default: {
        const never = ch;
        return never;
      }
    }
  });
}

export function safeHttpUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch {
    return "";
  }
  return "";
}

export function confidenceClass(confidence) {
  return CONFIDENCE_CLASS[confidence] || "unknown";
}

export function personHref(id) {
  return `person.html?id=${encodeURIComponent(id)}`;
}

export function treeHref(id) {
  return `chart.html?focus=${encodeURIComponent(id)}`;
}

function monthName(monthNumber) {
  const index = Number(monthNumber) - 1;
  return MONTHS[index] || "";
}

export function formatEventDate(event) {
  if (!event) return "";
  const date = event.date || "";
  const precision = event.precision || "";
  if (!date) {
    if (precision === "about") return "About";
    return "";
  }
  if (/^\d{4}$/.test(date) || precision === "year") return date;
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(date);
  if (monthMatch || precision === "month") {
    const match = monthMatch || /^(\d{4})-(\d{2})/.exec(date);
    if (!match) return date;
    const month = monthName(match[2]);
    return month ? `${month} ${match[1]}` : match[1];
  }
  const dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (dayMatch) {
    const month = monthName(dayMatch[2]);
    const day = Number(dayMatch[3]);
    return month ? `${day} ${month} ${dayMatch[1]}` : date;
  }
  return date;
}

export function yearOf(event) {
  const date = event?.date;
  if (!date || typeof date !== "string") return "";
  const match = /^(\d{4})/.exec(date);
  return match ? match[1] : "";
}

export function lifespan(person) {
  if (!person || person.living) return "";
  const birth = yearOf(person.birth);
  const death = yearOf(person.death);
  if (birth && death) return `${birth}\u2013${death}`;
  if (birth) return `born ${birth}`;
  if (death) return `died ${death}`;
  return "";
}

export function comparePeople(a, b) {
  const aLiving = a.living ? 1 : 0;
  const bLiving = b.living ? 1 : 0;
  if (aLiving !== bLiving) return aLiving - bLiving;
  const aDate = a.birth?.date || "9999";
  const bDate = b.birth?.date || "9999";
  if (aDate !== bDate) return aDate < bDate ? -1 : 1;
  return a.name.localeCompare(b.name, "en");
}

export function photoSrc(filename) {
  return `photos/${encodeURIComponent(filename)}`;
}

export function isFamilySearchUrl(url) {
  const href = safeHttpUrl(url);
  if (!href) return false;
  try {
    const host = new URL(href).hostname.replace(/^www\./, "").toLowerCase();
    return host === "familysearch.org" || host.endsWith(".familysearch.org");
  } catch {
    return false;
  }
}

export function sourceLinkText(source) {
  const url = safeHttpUrl(source?.url);
  const title = String(source?.title || url || "Source").trim();
  if (!isFamilySearchUrl(url)) return title;
  if (/free account needed to view/i.test(title)) return title;
  if (/familysearch/i.test(title)) return `${title} (free account needed to view)`;
  return `${title} — FamilySearch (free account needed to view)`;
}

function normalizedPath(url) {
  const href = safeHttpUrl(url);
  if (!href) return "";
  try {
    const parsed = new URL(href);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return `${host}${parsed.pathname.replace(/\/$/, "")}`;
  } catch {
    return "";
  }
}

export function familySearchArkId(url) {
  const match = String(url || "").match(/\/ark:\/61903\/([^?#]+)/i);
  return match ? match[1].replace(/\/$/, "") : "";
}

export function findAGraveMemorialId(url) {
  const href = String(url || "");
  const memorial = href.match(/findagrave\.com\/memorial\/(\d+)/i);
  if (memorial) return memorial[1];
  const image = href.match(/images\.findagrave\.com\/photos\/\d+\/\d+\/(\d+)[_-]/i);
  return image ? image[1] : "";
}

function urlHost(url) {
  const href = safeHttpUrl(url);
  if (!href) return "";
  try {
    return new URL(href).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function addPhoto(list, seen, photo) {
  const filename = photo?.filename;
  if (!filename || seen.has(filename)) return;
  seen.add(filename);
  list.push(photo);
}

function urlsReferToSameRecord(sourceUrl, photoUrl) {
  if (!sourceUrl || !photoUrl) return false;
  if (normalizedPath(sourceUrl) && normalizedPath(sourceUrl) === normalizedPath(photoUrl)) return true;
  const ark = familySearchArkId(sourceUrl);
  if (ark && ark === familySearchArkId(photoUrl)) return true;
  const memorial = findAGraveMemorialId(sourceUrl);
  if (memorial && memorial === findAGraveMemorialId(photoUrl)) return true;
  const obituary = String(sourceUrl).match(/[?&]obId=(\d+)/i);
  if (obituary && String(photoUrl).includes(obituary[1])) return true;
  return false;
}

function isFindAGraveUrl(url) {
  const host = urlHost(url);
  return host === "findagrave.com" || host === "images.findagrave.com";
}

function factDescribesBurialOrStone(fact) {
  return /\bburied\b|\bburial\b|\bheadstone\b|\bmonument\b|\bcemetery\b|\bgrave\b/i.test(
    `${fact?.text || ""} ${(fact?.sources || []).map((source) => source.title || "").join(" ")}`,
  );
}

function isStonePhoto(photo) {
  const blob = `${photo?.filename || ""} ${photo?.caption || ""} ${photo?.source_url || ""}`;
  return /headstone|monument|findagrave|cemetery/i.test(blob);
}

export function imagesForFact(fact, personPhotos, allPhotos) {
  const photos = Array.isArray(personPhotos) ? personPhotos : [];
  const catalog = Array.isArray(allPhotos) && allPhotos.length ? allPhotos : photos;
  const sources = Array.isArray(fact?.sources) ? fact.sources : [];
  const found = [];
  const seen = new Set();

  // Pictures named on the fact itself (fact.pictures) come first.
  for (const filename of Array.isArray(fact?.pictures) ? fact.pictures : []) {
    const photo = catalog.find((item) => item.filename === filename) || photos.find((item) => item.filename === filename);
    if (photo) addPhoto(found, seen, photo);
  }

  for (const source of sources) {
    for (const photo of catalog) {
      if (urlsReferToSameRecord(source.url, photo.source_url)) addPhoto(found, seen, photo);
    }
  }

  const sameSiteHosts = new Set(["stmaryoldtown.org", "trahanfc.com"]);
  for (const source of sources) {
    const host = urlHost(source.url);
    if (!sameSiteHosts.has(host)) continue;
    for (const photo of photos) {
      if (urlHost(photo.source_url) === host) addPhoto(found, seen, photo);
    }
    if (host === "trahanfc.com") {
      for (const photo of photos) {
        if (/trahan-funeral-chapel/i.test(`${photo.filename || ""} ${photo.caption || ""}`)) {
          addPhoto(found, seen, photo);
        }
      }
    }
  }

  // Burial or stone facts get this person's headstone photographs even when the
  // citation is a FamilySearch grave index rather than a Find a Grave URL.
  if (factDescribesBurialOrStone(fact)) {
    for (const photo of photos) {
      if (isFindAGraveUrl(photo.source_url) || isStonePhoto(photo)) addPhoto(found, seen, photo);
    }
  }

  if (sources.some((source) => !source.url && /photograph|headstone|monument photo/i.test(source.title || ""))) {
    for (const photo of photos) addPhoto(found, seen, photo);
  }

  return found;
}

export function unusedPhotos(personPhotos, facts, allPhotos) {
  const used = new Set();
  for (const fact of facts || []) {
    for (const photo of imagesForFact(fact, personPhotos, allPhotos)) used.add(photo.filename);
  }
  return (personPhotos || []).filter((photo) => photo?.filename && !used.has(photo.filename));
}

// Living relatives are shown as "Living", except the few whose name alone was approved
// for the public site (shown_name in people.json). Nothing else about them is shown.
export function livingLabel(person) {
  return person && person.living && person.shown_name ? person.shown_name : "Living";
}
