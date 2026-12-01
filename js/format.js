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
