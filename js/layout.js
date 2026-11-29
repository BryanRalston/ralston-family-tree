export const CARD_W = 188;
export const CARD_H = 80;
export const SPOUSE_GAP = 48;
export const SIB_GAP = 36;
export const ROOT_GAP = 96;
export const ROW_STEP = 176;
export const PAD = 56;

const HOME_ID = "emery-ellsworth-ralston";

function marriageKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function findHub(members, byId) {
  const set = new Set(members);
  const hubs = members.filter((id) => {
    const spouses = byId.get(id).spouses || [];
    return spouses.filter((spouseId) => set.has(spouseId)).length >= 2;
  });
  return hubs.length === 1 ? hubs[0] : null;
}

function rootAnchor(members, byId) {
  if (members.length === 1) return members[0];
  const hub = findHub(members, byId);
  if (hub) return hub;
  const males = members.filter((id) => byId.get(id).sex === "M");
  if (members.length === 2 && males.length === 1) return males[0];
  return members.slice().sort((a, b) => byId.get(a).name.localeCompare(byId.get(b).name, "en"))[0];
}

function compareKids(a, b, byId) {
  const left = byId.get(a);
  const right = byId.get(b);
  const livingDelta = (left.living ? 1 : 0) - (right.living ? 1 : 0);
  if (livingDelta) return livingDelta;
  const leftDate = left.birth?.date || "9999";
  const rightDate = right.birth?.date || "9999";
  if (leftDate !== rightDate) return leftDate < rightDate ? -1 : 1;
  return left.name.localeCompare(right.name, "en");
}

function earliestChildDate(sideId, hubId, marriageByKey, byId) {
  const marriage = marriageByKey.get(marriageKey(sideId, hubId));
  const dates = (marriage?.children || [])
    .map((id) => byId.get(id).birth?.date)
    .filter(Boolean)
    .sort();
  return dates[0] || "9999";
}

function orderMembers(cluster, marriageByKey, byId) {
  const members = cluster.members.slice();
  if (members.length <= 1) return members;
  const hub = findHub(members, byId);
  if (hub) {
    const sides = members.filter((id) => id !== hub);
    sides.sort((a, b) => {
      const dateDelta = earliestChildDate(a, hub, marriageByKey, byId).localeCompare(
        earliestChildDate(b, hub, marriageByKey, byId),
      );
      if (dateDelta) return dateDelta;
      return byId.get(a).name.localeCompare(byId.get(b).name, "en");
    });
    return [sides[0], hub, sides[1]].filter(Boolean);
  }
  const anchor = cluster.anchor;
  const other = members.find((id) => id !== anchor);
  if (anchor && other && members.includes(anchor)) return [anchor, other];
  return members;
}

function find(parent, id) {
  let current = id;
  while (parent.get(current) !== current) {
    parent.set(current, parent.get(parent.get(current)));
    current = parent.get(current);
  }
  return current;
}

function unite(parent, a, b) {
  const left = find(parent, a);
  const right = find(parent, b);
  if (left !== right) parent.set(right, left);
}

/**
 * Lay out every person once.
 * Spouses sit side by side. Children sit under the parent who carries the
 * line from the earliest Ralston; the other parent's family is a separate
 * block with a cross-link back to the spouse who married in.
 */
export function layoutForest(people) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const marriageByKey = new Map();

  function addMarriage(a, b) {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    const key = marriageKey(a, b);
    if (!marriageByKey.has(key)) {
      marriageByKey.set(key, { key, partners: key.split("|"), children: [] });
    }
  }

  for (const person of people) {
    for (const spouseId of person.spouses || []) addMarriage(person.id, spouseId);
    const parents = person.parents || [];
    if (parents.length === 2) addMarriage(parents[0], parents[1]);
  }
  for (const person of people) {
    const parents = person.parents || [];
    if (parents.length !== 2) continue;
    const marriage = marriageByKey.get(marriageKey(parents[0], parents[1]));
    if (marriage) marriage.children.push(person.id);
  }

  const rowMemo = new Map();
  const rowStack = new Set();
  function unionRow(key) {
    if (rowMemo.has(key)) return rowMemo.get(key);
    if (rowStack.has(key)) return 0;
    rowStack.add(key);
    const marriage = marriageByKey.get(key);
    let row = 0;
    for (const partnerId of marriage.partners) {
      const parents = byId.get(partnerId).parents || [];
      if (parents.length === 2) {
        row = Math.max(row, unionRow(marriageKey(parents[0], parents[1])) + 1);
      }
    }
    rowStack.delete(key);
    rowMemo.set(key, row);
    return row;
  }
  for (const key of marriageByKey.keys()) unionRow(key);

  function personRow(id) {
    const person = byId.get(id);
    const spouses = person.spouses || [];
    if (spouses.length) {
      return Math.max(...spouses.map((spouseId) => unionRow(marriageKey(id, spouseId))));
    }
    const parents = person.parents || [];
    if (parents.length === 2) return unionRow(marriageKey(parents[0], parents[1])) + 1;
    return 0;
  }

  const uf = new Map(people.map((person) => [person.id, person.id]));
  for (const person of people) {
    for (const spouseId of person.spouses || []) {
      if (byId.has(spouseId)) unite(uf, person.id, spouseId);
    }
  }

  const memberGroups = new Map();
  for (const person of people) {
    const root = find(uf, person.id);
    if (!memberGroups.has(root)) memberGroups.set(root, []);
    memberGroups.get(root).push(person.id);
  }

  const clusters = [];
  const clusterOf = new Map();
  for (const members of memberGroups.values()) {
    const cluster = {
      members,
      row: Math.max(...members.map((id) => personRow(id))),
      childClusters: [],
      placed: false,
      anchor: null,
      subW: 0,
      kidsW: 0,
    };
    clusters.push(cluster);
    for (const id of members) clusterOf.set(id, cluster);
  }

  function biologicalChildren(cluster) {
    const ids = new Set(cluster.members);
    const children = [];
    const seen = new Set();
    for (const marriage of marriageByKey.values()) {
      if (!marriage.partners.every((id) => ids.has(id))) continue;
      for (const childId of marriage.children) {
        if (seen.has(childId)) continue;
        seen.add(childId);
        children.push(childId);
      }
    }
    children.sort((a, b) => compareKids(a, b, byId));
    return children;
  }

  const childLinks = [];
  const crossLinks = [];

  function walk(cluster, parentCluster, viaChildId) {
    if (cluster.placed) {
      if (parentCluster && viaChildId && cluster.members.includes(viaChildId)) {
        const parents = byId.get(viaChildId).parents || [];
        if (
          parents.length === 2 &&
          parentCluster.members.includes(parents[0]) &&
          parentCluster.members.includes(parents[1])
        ) {
          crossLinks.push({ parents: parents.slice(), child: viaChildId });
        }
      }
      return;
    }
    cluster.placed = true;
    cluster.origin = parentCluster ? parentCluster.origin : cluster;
    if (parentCluster) {
      cluster.anchor =
        viaChildId && cluster.members.includes(viaChildId)
          ? viaChildId
          : cluster.members[0];
      parentCluster.childClusters.push(cluster);
      const parents = byId.get(cluster.anchor).parents || [];
      if (parents.length === 2) childLinks.push({ parents: parents.slice(), child: cluster.anchor });
    } else {
      cluster.anchor = cluster.anchor || rootAnchor(cluster.members, byId);
    }
    for (const childId of biologicalChildren(cluster)) {
      walk(clusterOf.get(childId), cluster, childId);
    }
  }

  const roots = clusters.filter((cluster) =>
    cluster.members.every((id) => (byId.get(id).parents || []).length === 0),
  );
  for (const cluster of roots) cluster.anchor = rootAnchor(cluster.members, byId);

  const main =
    roots.find((cluster) => cluster.members.includes("samuel-ralston-elder")) || roots[0];
  roots.sort((a, b) => {
    if (a === main) return -1;
    if (b === main) return 1;
    const aName = byId.get(a.anchor).name;
    const bName = byId.get(b.anchor).name;
    return aName.localeCompare(bName, "en");
  });

  for (const cluster of roots) walk(cluster, null, null);
  for (const cluster of clusters) {
    if (!cluster.placed) walk(cluster, null, null);
  }

  function ownWidth(cluster) {
    const count = cluster.members.length;
    return count * CARD_W + Math.max(0, count - 1) * SPOUSE_GAP;
  }

  function measure(cluster) {
    for (const child of cluster.childClusters) measure(child);
    const own = ownWidth(cluster);
    let kids = 0;
    cluster.childClusters.forEach((child, index) => {
      kids += child.subW + (index ? SIB_GAP : 0);
    });
    cluster.kidsW = kids;
    cluster.subW = Math.max(own, kids, CARD_W);
  }

  const positions = {};
  function placeInto(cluster, left, target) {
    const own = ownWidth(cluster);
    const membersLeft = left + (cluster.subW - own) / 2;
    const ordered = orderMembers(cluster, marriageByKey, byId);
    const y = PAD + cluster.row * ROW_STEP;
    ordered.forEach((id, index) => {
      target[id] = {
        x: membersLeft + index * (CARD_W + SPOUSE_GAP),
        y,
      };
    });
    let childLeft = left + (cluster.subW - cluster.kidsW) / 2;
    for (const child of cluster.childClusters) {
      placeInto(child, childLeft, target);
      childLeft += child.subW + SIB_GAP;
    }
  }

  function boxesOf(target) {
    return Object.values(target).map((position) => ({
      x: position.x,
      y: position.y,
      w: CARD_W,
      h: CARD_H,
    }));
  }

  function overlaps(a, b, gap) {
    return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
  }

  function collides(localBoxes, offset, occupied) {
    return localBoxes.some((box) => {
      const moved = { x: box.x + offset, y: box.y, w: box.w, h: box.h };
      return occupied.some((other) => overlaps(moved, other, 28));
    });
  }

  function findOffset(localBoxes, desired, occupied) {
    if (!collides(localBoxes, desired, occupied)) return desired;
    const step = 20;
    for (let attempt = 1; attempt < 2500; attempt += 1) {
      const right = desired + attempt * step;
      const left = desired - attempt * step;
      if (left >= PAD && !collides(localBoxes, left, occupied)) return left;
      if (!collides(localBoxes, right, occupied)) return right;
    }
    return desired;
  }

  for (const cluster of roots) measure(cluster);

  const mainRoot = main || roots[0];
  if (mainRoot) placeInto(mainRoot, PAD, positions);
  const occupied = boxesOf(positions);

  const pending = roots.filter((cluster) => cluster !== mainRoot);
  function attachmentChild(root) {
    const hits = crossLinks.filter((link) => {
      const parentCluster = clusterOf.get(link.parents[0]);
      return parentCluster && parentCluster.origin === root && positions[link.child];
    });
    if (!hits.length) return null;
    hits.sort((a, b) => positions[a.child].x - positions[b.child].x);
    return hits[0].child;
  }

  while (pending.length) {
    const ready = pending.filter((root) => attachmentChild(root));
    const batch = (ready.length ? ready : pending.slice()).sort((a, b) => a.subW - b.subW);
    for (const root of batch) {
      const index = pending.indexOf(root);
      if (index >= 0) pending.splice(index, 1);
      const local = {};
      placeInto(root, 0, local);
      const localBoxes = boxesOf(local);
      const childId = ready.length ? attachmentChild(root) : null;
      let desired = PAD;
      if (childId) {
        const link = crossLinks.find((item) => {
          const parentCluster = clusterOf.get(item.parents[0]);
          return item.child === childId && parentCluster && parentCluster.origin === root;
        });
        const parentXs = (link?.parents || [])
          .map((id) => local[id]?.x)
          .filter((value) => typeof value === "number");
        const parentMid = parentXs.length
          ? parentXs.reduce((sum, value) => sum + value, 0) / parentXs.length + CARD_W / 2
          : root.subW / 2;
        desired = positions[childId].x + CARD_W / 2 - parentMid;
        if (desired < PAD) desired = PAD;
      } else {
        const rightEdge = occupied.reduce((max, box) => Math.max(max, box.x + box.w), PAD);
        desired = rightEdge + ROOT_GAP;
      }
      const offset = findOffset(localBoxes, desired, occupied);
      for (const [id, position] of Object.entries(local)) {
        const moved = { x: position.x + offset, y: position.y };
        positions[id] = moved;
        occupied.push({ x: moved.x, y: moved.y, w: CARD_W, h: CARD_H });
      }
    }
    if (!ready.length) break;
  }

  const rightEdge = () => occupied.reduce((max, box) => Math.max(max, box.x + box.w), PAD);
  for (const cluster of clusters) {
    if (cluster.members.every((id) => positions[id])) continue;
    const local = {};
    placeInto(cluster, 0, local);
    const offset = findOffset(boxesOf(local), rightEdge() + ROOT_GAP, occupied);
    for (const [id, position] of Object.entries(local)) {
      if (positions[id]) continue;
      const moved = { x: position.x + offset, y: position.y };
      positions[id] = moved;
      occupied.push({ x: moved.x, y: moved.y, w: CARD_W, h: CARD_H });
    }
  }

  const spousePairs = [];
  for (const cluster of clusters) {
    const ordered = orderMembers(cluster, marriageByKey, byId);
    for (let index = 0; index < ordered.length - 1; index += 1) {
      const a = ordered[index];
      const b = ordered[index + 1];
      if ((byId.get(a).spouses || []).includes(b)) spousePairs.push([a, b]);
    }
  }

  let width = PAD;
  let height = PAD;
  for (const position of Object.values(positions)) {
    width = Math.max(width, position.x + CARD_W + PAD);
    height = Math.max(height, position.y + CARD_H + PAD);
  }

  const homeId = byId.has(HOME_ID) ? HOME_ID : people.find((person) => !person.living)?.id || people[0]?.id;

  return {
    positions,
    spousePairs,
    childLinks,
    crossLinks,
    width,
    height,
    homeId,
    card: { w: CARD_W, h: CARD_H },
  };
}

function marriagePoint(positions, a, b) {
  const left = positions[a].x <= positions[b].x ? positions[a] : positions[b];
  const right = left === positions[a] ? positions[b] : positions[a];
  return {
    midX: (left.x + CARD_W + right.x) / 2,
    y: left.y + CARD_H / 2,
    bottom: Math.max(positions[a].y, positions[b].y) + CARD_H,
  };
}

function columnIsClear(positions, x, y1, y2, ignore) {
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);
  for (const [id, box] of Object.entries(positions)) {
    if (ignore.has(id)) continue;
    if (box.y + CARD_H <= top + 1 || box.y >= bottom - 1) continue;
    if (x > box.x + 1 && x < box.x + CARD_W - 1) return false;
  }
  return true;
}

/** Orthogonal path through the gaps between rows, so a cross-family line does not slice through someone else. */
export function crossLinkPath(layout, link) {
  const { positions } = layout;
  const point = marriagePoint(positions, link.parents[0], link.parents[1]);
  const child = positions[link.child];
  const childX = child.x + CARD_W / 2;
  const belowParent = point.bottom + 28;
  const aboveChild = child.y - 28;
  const ignore = new Set([...link.parents, link.child]);
  if (!(aboveChild > belowParent + 8)) {
    const bend = (point.bottom + child.y) / 2;
    return `M ${point.midX} ${point.y} C ${point.midX} ${bend}, ${childX} ${bend}, ${childX} ${child.y}`;
  }
  const candidates = new Set([childX, point.midX, child.x - 16, child.x + CARD_W + 16]);
  const spanLeft = Math.min(point.midX, childX);
  const spanRight = Math.max(point.midX, childX);
  for (let x = spanLeft; x <= spanRight; x += 16) candidates.add(x);
  const ordered = [...candidates].sort((a, b) => Math.abs(a - childX) - Math.abs(b - childX));
  let lane = ordered.find((x) => columnIsClear(positions, x, belowParent, aboveChild, ignore));
  if (lane == null) {
    for (let delta = 24; delta < 6000 && lane == null; delta += 24) {
      if (columnIsClear(positions, childX + delta, belowParent, aboveChild, ignore)) lane = childX + delta;
      else if (columnIsClear(positions, childX - delta, belowParent, aboveChild, ignore)) lane = childX - delta;
    }
  }
  if (lane == null) lane = childX;
  return `M ${point.midX} ${point.y} L ${point.midX} ${belowParent} L ${lane} ${belowParent} L ${lane} ${aboveChild} L ${childX} ${aboveChild} L ${childX} ${child.y}`;
}
