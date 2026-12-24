// Shared helpers for the v4 pages (person extras, branches, learn, gallery, search).
// Everything is computed from the public site data; living people are only ever shown as "Living".

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

const urls = {
  learn: new URL("../data/learn.json", import.meta.url),
  timeline: new URL("../data/timeline.json", import.meta.url),
  places: new URL("../data/places.json", import.meta.url),
};
const cache = {};
export function loadJson(name) {
  if (!cache[name]) {
    cache[name] = fetch(urls[name]).then((r) => {
      if (!r.ok) throw new Error("Could not load " + name + ".json (" + r.status + ").");
      return r.json();
    }).catch((e) => { cache[name] = null; throw e; });
  }
  return cache[name];
}

export const BRANCH_ORDER = ["Ralston", "Barrett", "Gusack", "Schaefer"];

// ---------- relationship graph ----------
// Nodes are person ids. Living people are kept in the graph so generations are not dropped,
// but they are displayed only as "Living".

export function parentsOf(db, id) {
  const p = db.byId.get(id);
  return (p?.parents || []).filter((x) => db.byId.has(x));
}
export function childrenOf(db, id) {
  const p = db.byId.get(id);
  return (p?.children || []).filter((x) => db.byId.has(x));
}
export function spousesOf(db, id) {
  const p = db.byId.get(id);
  return (p?.spouses || []).filter((x) => db.byId.has(x));
}

export function siblingsOf(db, person) {
  const out = new Set();
  for (const par of parentsOf(db, person.id)) {
    for (const c of childrenOf(db, par)) if (c !== person.id) out.add(c);
  }
  return [...out].map((id) => db.byId.get(id));
}

// ancestor id -> { depth, prev } (prev = the child on the way down to the start person)
export function ancestorsOf(db, id) {
  const found = new Map([[id, { depth: 0, prev: null }]]);
  let frontier = [id];
  while (frontier.length) {
    const next = [];
    for (const cur of frontier) {
      for (const par of parentsOf(db, cur)) {
        if (!found.has(par)) {
          found.set(par, { depth: found.get(cur).depth + 1, prev: cur });
          next.push(par);
        }
      }
    }
    frontier = next;
  }
  return found;
}

function pathUp(anc, target) {
  // from the start person up to target
  const path = [];
  let cur = target;
  while (cur !== null && cur !== undefined) {
    path.push(cur);
    if (anc.get(cur).depth === 0) break;
    cur = anc.get(cur).prev;
  }
  return path;
}

const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
function ordinal(n) { return ORDINALS[n] || n + "th"; }
function greats(n) {
  if (n <= 0) return "";
  if (n === 1) return "great-";
  if (n === 2) return "great-great-";
  return n + "× great-";
}
function sexWord(person, m, f, neutral) {
  if (person?.sex === "M") return m;
  if (person?.sex === "F") return f;
  return neutral;
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// Term for B as seen from A ("B is A's ___"), for a blood relation with depths da (A up to common ancestor) and db.
export function bloodTerm(db, bId, da, db_, sharedParents, bParentsKnown) {
  const B = db.byId.get(bId);
  if (db_ === 0) {
    // B is an ancestor of A
    if (da === 1) return sexWord(B, "father", "mother", "parent");
    return greats(da - 2) + sexWord(B, "grandfather", "grandmother", "grandparent");
  }
  if (da === 0) {
    if (db_ === 1) return sexWord(B, "son", "daughter", "child");
    return greats(db_ - 2) + sexWord(B, "grandson", "granddaughter", "grandchild");
  }
  if (da === 1 && db_ === 1) {
    if (sharedParents === 1 && bParentsKnown) return sexWord(B, "half-brother", "half-sister", "half-sibling");
    return sexWord(B, "brother", "sister", "sibling");
  }
  if (da === 1) {
    // B is a descendant of A's sibling
    if (db_ === 2) return sexWord(B, "nephew", "niece", "niece or nephew");
    return greats(db_ - 3) + sexWord(B, "grandnephew", "grandniece", "grandniece or grandnephew");
  }
  if (db_ === 1) {
    if (da === 2) return sexWord(B, "uncle", "aunt", "aunt or uncle");
    return greats(da - 3) + sexWord(B, "great-uncle", "great-aunt", "great-aunt or great-uncle");
  }
  const degree = Math.min(da, db_) - 1;
  const removed = Math.abs(da - db_);
  let term = ordinal(degree) + " cousin";
  if (removed === 1) term += " once removed";
  else if (removed === 2) term += " twice removed";
  else if (removed > 2) term += " " + removed + " times removed";
  return term;
}

// Explain a relationship term in plain words (tap-to-explain).
export function explainTerm(term) {
  const t = term.toLowerCase();
  const GLOSSARY = glossary();
  for (const g of GLOSSARY) if (g.match && g.match.test(t)) return g;
  return null;
}

export function glossary() {
  return [
    { term: "Parent, child", text: "Your parents are your mother and father. Their children are you and your brothers and sisters." },
    { term: "Grandparent, grandchild", text: "A grandparent is a parent of one of your parents. A grandchild is a child of your child." },
    { term: "Great-grandparent", match: /great-grand(parent|father|mother)/, text: "A great-grandparent is a parent of one of your grandparents, three generations back. Each extra “great” goes one more generation back: a great-great-grandparent is four generations back, and “3× great” means three “greats”." },
    { term: "Great-grandchild", match: /great-grand(child|son|daughter)/, text: "A great-grandchild is a grandchild of your child, three generations down." },
    { term: "Sibling", match: /^(half-)?(brother|sister|sibling)$/, text: "Brothers and sisters. Half-brothers or half-sisters share only one parent." },
    { term: "Aunt, uncle, niece, nephew", match: /^(great-)*(uncle|aunt|nephew|niece)|aunt or uncle|niece or nephew/, text: "An aunt or uncle is a brother or sister of one of your parents. A niece or nephew is a child of your brother or sister. A great-aunt or great-uncle is an aunt or uncle of one of your parents." },
    { term: "Cousin", match: /cousin/, text: "Cousins share a grandparent or an earlier ancestor but are not brothers, sisters, aunts, uncles, nieces or nephews. First cousins share grandparents, second cousins share great-grandparents, and so on. “Removed” counts the generations between the two cousins: your parent’s first cousin is your first cousin once removed." },
    { term: "In-law", match: /in-law|married/, text: "An in-law is related by marriage, for example the husband of a sister, or the parent of a spouse." },
    { term: "Spouse", match: /^(husband|wife|spouse)$/, text: "A husband or wife." },
  ];
}

function commonParentCount(db, a, b) {
  const pa = new Set(parentsOf(db, a));
  return parentsOf(db, b).filter((x) => pa.has(x)).length;
}

// Find how B is related to A. Returns null when no link is recorded.
export function relationship(db, aId, bId, allowInLaws = true) {
  if (aId === bId) return { same: true };
  const A = db.byId.get(aId), B = db.byId.get(bId);
  if (!A || !B) return null;

  if (spousesOf(db, aId).includes(bId)) {
    return { kind: "spouse", term: sexWord(B, "husband", "wife", "spouse"), path: [aId, bId] };
  }

  const ancA = ancestorsOf(db, aId);
  const ancB = ancestorsOf(db, bId);
  let best = null;
  for (const [c, infoA] of ancA) {
    const infoB = ancB.get(c);
    if (!infoB) continue;
    const score = infoA.depth + infoB.depth;
    if (!best || score < best.score || (score === best.score && Math.max(infoA.depth, infoB.depth) < Math.max(best.da, best.db))) {
      best = { c, da: infoA.depth, db: infoB.depth, score };
    }
  }
  if (best) {
    const up = pathUp(ancA, best.c).reverse();  // A ... common
    const down = pathUp(ancB, best.c); // common ... B
    const shared = best.da === 1 && best.db === 1 ? commonParentCount(db, aId, bId) : 0;
    const term = bloodTerm(db, bId, best.da, best.db, shared, parentsOf(db, bId).length >= 2 && parentsOf(db, aId).length >= 2);
    const reverse = bloodTerm(db, aId, best.db, best.da, shared, parentsOf(db, bId).length >= 2 && parentsOf(db, aId).length >= 2);
    return { kind: "blood", term, reverse, common: best.c, da: best.da, db: best.db, path: up.concat(down.slice(1)) };
  }

  // Marriage links: B is the spouse of a blood relative of A, or A is the spouse of a blood relative of B.
  for (const s of spousesOf(db, bId)) {
    if (s === aId) continue;
    const r = allowInLaws ? relationship(db, aId, s, false) : null;
    if (r && r.kind === "blood") {
      return { kind: "inlaw", term: sexWord(B, "husband", "wife", "spouse") + " of " + possessive(nameOf(db, aId)) + " " + r.term, path: r.path.concat([bId]), via: s };
    }
  }
  for (const s of spousesOf(db, aId)) {
    const r = allowInLaws ? relationship(db, s, bId, false) : null;
    if (r && r.kind === "blood") {
      return { kind: "inlaw", term: r.term + " of " + possessive(nameOf(db, aId)) + " " + sexWord(db.byId.get(s), "husband", "wife", "spouse"), path: [aId, s].concat(r.path.slice(1)), via: s };
    }
  }
  // Both married into the family: spouse of X, where X is a blood relative of spouse of A.
  for (const s of spousesOf(db, aId)) {
    for (const t of spousesOf(db, bId)) {
      const r = allowInLaws ? relationship(db, s, t, false) : null;
      if (r && r.kind === "blood") {
        return { kind: "inlaw", term: sexWord(B, "husband", "wife", "spouse") + " of " + nameOf(db, t) + ", who is the " + r.term + " of " + possessive(nameOf(db, aId)) + " " + sexWord(db.byId.get(s), "husband", "wife", "spouse"), path: [aId, s].concat(r.path.slice(1), [bId]), via: t };
      }
    }
  }
  // Otherwise, look for any path through the family (for example two sides joined by a marriage
  // of living relatives). The path is shown, but no relationship word is guessed.
  const path = anyPath(db, aId, bId);
  if (path) return { kind: "path", term: "", path };
  return null;
}

function neighbours(db, id) {
  return [...parentsOf(db, id), ...childrenOf(db, id), ...spousesOf(db, id)];
}

export function anyPath(db, aId, bId) {
  const prev = new Map([[aId, null]]);
  let frontier = [aId];
  while (frontier.length) {
    const next = [];
    for (const cur of frontier) {
      for (const n of neighbours(db, cur)) {
        if (prev.has(n)) continue;
        prev.set(n, cur);
        if (n === bId) {
          const path = [n];
          let c = cur;
          while (c !== null) { path.push(c); c = prev.get(c); }
          return path.reverse();
        }
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

export function nameOf(db, id) {
  const p = db.byId.get(id);
  if (!p) return "";
  return p.living ? (p.shown_name || "Living") : p.name;
}
export function possessive(name) {
  return /s$/.test(name) ? name + "’" : name + "’s";
}
export { cap };
