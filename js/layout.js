export const CARD_W = 188;
export const CARD_H = 80;
export const SPOUSE_GAP = 48;
export const SIB_GAP = 36;
export const ROOT_GAP = 96;
export const ROW_STEP = 176;
export const PAD = 56;

// Gap kept between two neighbouring branches or families on the same row.
const BRANCH_GAP = 44;
// Extra gap between two separate top-level families placed side by side.
const FAMILY_GAP = 72;

const MAIN_ROOT_ID = "samuel-ralston-elder";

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
 * Classic top-down family tree.
 *
 * Rows are generations: the oldest known generation is on the top row, every
 * parent couple sits exactly one row above its children, and spouses share a
 * row. Each couple sits side by side with its children in the row below,
 * centred under it. Branches are packed by their outlines (contour packing),
 * so a sibling is tucked next to a wide branch wherever the rows allow, and
 * there are no long empty runs.
 *
 * A couple whose two partners both have parents in the chart is drawn under
 * one partner's parents (the side reached first from the main Ralston line);
 * the other partner's parents are a separate block joined by an "other parent"
 * link, placed as close to that partner as the free space allows.
 */
export function layoutForest(people) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const parentsOf = (id) => (byId.get(id)?.parents || []).filter((pid) => byId.has(pid));
  const spousesOf = (id) => (byId.get(id)?.spouses || []).filter((sid) => byId.has(sid));
  const marriageByKey = new Map();

  function addMarriage(a, b) {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    const key = marriageKey(a, b);
    if (!marriageByKey.has(key)) {
      marriageByKey.set(key, { key, partners: key.split("|"), children: [] });
    }
  }

  for (const person of people) {
    for (const spouseId of spousesOf(person.id)) addMarriage(person.id, spouseId);
    const parents = parentsOf(person.id);
    if (parents.length === 2) addMarriage(parents[0], parents[1]);
  }
  for (const person of people) {
    const parents = parentsOf(person.id);
    if (parents.length !== 2) continue;
    const marriage = marriageByKey.get(marriageKey(parents[0], parents[1]));
    if (marriage) marriage.children.push(person.id);
  }

  // ---- generations -------------------------------------------------------
  // Start from the ancestor depth, then push people (and their ancestors) down
  // until spouses share a row and every child is exactly one row below its parents.
  const depthMemo = new Map();
  const depthStack = new Set();
  function depth(id) {
    if (depthMemo.has(id)) return depthMemo.get(id);
    if (depthStack.has(id)) return 0;
    depthStack.add(id);
    let d = 0;
    for (const pid of parentsOf(id)) d = Math.max(d, depth(pid) + 1);
    depthStack.delete(id);
    depthMemo.set(id, d);
    return d;
  }
  const gen = new Map(people.map((person) => [person.id, depth(person.id)]));
  // children lookup
  const kidsOf = new Map(people.map((person) => [person.id, []]));
  for (const person of people) for (const pid of parentsOf(person.id)) kidsOf.get(pid).push(person.id);

  function pushAncestors(id, target) {
    if (gen.get(id) >= target) return;
    gen.set(id, target);
    for (const pid of parentsOf(id)) pushAncestors(pid, target - 1);
    for (const sid of spousesOf(id)) {
      if (gen.get(sid) < target) {
        gen.set(sid, target);
        for (const pid of parentsOf(sid)) pushAncestors(pid, target - 1);
      }
    }
  }

  for (let round = 0; round < 200; round += 1) {
    let changed = false;
    const before = new Map(gen);
    for (const person of people) {
      const id = person.id;
      for (const sid of spousesOf(id)) {
        const m = Math.max(gen.get(id), gen.get(sid));
        if (gen.get(id) < m) pushAncestors(id, m);
        if (gen.get(sid) < m) pushAncestors(sid, m);
      }
      const parents = parentsOf(id);
      if (parents.length) {
        const need = Math.max(...parents.map((pid) => gen.get(pid))) + 1;
        if (gen.get(id) < need) gen.set(id, need);
        for (const pid of parents) pushAncestors(pid, gen.get(id) - 1);
      }
    }
    for (const [id, value] of gen) if (before.get(id) !== value) changed = true;
    if (!changed) break;
  }
  const minGen = Math.min(...gen.values());
  for (const [id, value] of gen) gen.set(id, value - minGen);

  // ---- spouse clusters ---------------------------------------------------
  const uf = new Map(people.map((person) => [person.id, person.id]));
  for (const person of people) {
    for (const spouseId of spousesOf(person.id)) unite(uf, person.id, spouseId);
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
      row: Math.max(...members.map((id) => gen.get(id))),
      childClusters: [],
      placed: false,
      anchor: null,
      origin: null,
      order: [],
      kids: [],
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
        const parents = parentsOf(viaChildId);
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
      const parents = parentsOf(cluster.anchor);
      if (parents.length === 2) childLinks.push({ parents: parents.slice(), child: cluster.anchor });
    } else {
      cluster.anchor = cluster.anchor || rootAnchor(cluster.members, byId);
    }
    for (const childId of biologicalChildren(cluster)) {
      walk(clusterOf.get(childId), cluster, childId);
    }
  }

  const roots = clusters.filter((cluster) =>
    cluster.members.every((id) => parentsOf(id).length === 0),
  );
  for (const cluster of roots) cluster.anchor = rootAnchor(cluster.members, byId);

  const main =
    roots.find((cluster) => cluster.members.includes(MAIN_ROOT_ID)) || roots[0];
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

  // Make sure every parent-child pair is drawn, even for unusual data.
  const drawn = new Set();
  for (const link of [...childLinks, ...crossLinks]) drawn.add(`${link.child}|${link.parents.slice().sort().join("|")}`);
  for (const person of people) {
    const parents = parentsOf(person.id);
    if (parents.length !== 2) continue;
    const key = `${person.id}|${parents.slice().sort().join("|")}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    crossLinks.push({ parents: parents.slice(), child: person.id });
  }

  for (const cluster of clusters) {
    cluster.order = orderMembers(cluster, marriageByKey, byId);
    // Children grouped by the marriage they come from, in member order.
    const groups = [];
    const seen = new Set();
    const ordered = cluster.order;
    const pairs = [];
    for (let i = 0; i < ordered.length - 1; i += 1) pairs.push([ordered[i], ordered[i + 1]]);
    if (!pairs.length) pairs.push([ordered[0], null]);
    for (const pair of pairs) {
      const kids = cluster.childClusters.filter((child) => {
        if (seen.has(child)) return false;
        const parents = parentsOf(child.anchor);
        if (pair[1] == null) return true;
        return parents.includes(pair[0]) && parents.includes(pair[1]);
      });
      kids.forEach((k) => seen.add(k));
      groups.push({ pair, kids });
    }
    const rest = cluster.childClusters.filter((child) => !seen.has(child));
    if (rest.length) groups[groups.length - 1].kids.push(...rest);
    // A child whose spouse has parents drawn in another family goes to the edge
    // on that spouse's side, so the other family can sit right beside them and
    // the brothers and sisters stay together.
    const sideOf = (kid) => {
      let side = 0;
      for (const link of crossLinks) {
        if (!kid.members.includes(link.child) || link.child === kid.anchor) continue;
        const i = kid.order.indexOf(link.child);
        const a = kid.order.indexOf(kid.anchor);
        if (i < a) side = -1;
        else if (i > a) side = 1;
      }
      return side;
    };
    for (const group of groups) {
      const left = group.kids.filter((k) => sideOf(k) < 0);
      const mid = group.kids.filter((k) => sideOf(k) === 0);
      const right = group.kids.filter((k) => sideOf(k) > 0);
      group.kids = [...left, ...mid, ...right];
    }
    cluster.groups = groups;
  }

  function ownWidth(cluster) {
    const count = cluster.members.length;
    return count * CARD_W + Math.max(0, count - 1) * SPOUSE_GAP;
  }

  // ---- other-parent families -------------------------------------------
  const primaryParent = new Map();
  for (const cluster of clusters) {
    for (const child of cluster.childClusters) primaryParent.set(child, cluster);
  }
  function topOf(cluster) {
    let current = cluster;
    const seen = new Set();
    while (primaryParent.has(current) && !seen.has(current)) {
      seen.add(current);
      current = primaryParent.get(current);
    }
    return current;
  }

  const attachments = new Map(); // cluster -> [{ root, links: [] }]
  const attachedRoots = new Set();
  const linkOrder = crossLinks.slice().sort((a, b) => {
    const ca = clusterOf.get(a.child);
    const cb = clusterOf.get(b.child);
    return (cb?.row ?? 0) - (ca?.row ?? 0);
  });
  for (const link of linkOrder) {
    const childCluster = clusterOf.get(link.child);
    const parentCluster = clusterOf.get(link.parents[0]);
    if (!childCluster || !parentCluster) continue;
    const root = topOf(parentCluster);
    if (root === topOf(childCluster) || root === main) continue;
    let list = attachments.get(childCluster);
    if (!list) attachments.set(childCluster, (list = []));
    let entry = list.find((item) => item.root === root);
    if (!entry) {
      if (attachedRoots.has(root)) continue;
      attachedRoots.add(root);
      entry = { root, links: [] };
      list.push(entry);
    }
    entry.links.push(link);
  }

  function centreOfMembers(cluster, left, ids) {
    const xs = ids
      .map((id) => cluster.order.indexOf(id))
      .filter((i) => i >= 0)
      .map((i) => left + i * (CARD_W + SPOUSE_GAP) + CARD_W / 2);
    return xs.reduce((s, v) => s + v, 0) / xs.length;
  }

  function blocksCollide(a, b, dx, gap) {
    for (const [row, blist] of b.ext) {
      const ea = a.ext.get(row);
      if (!ea) continue;
      for (const [bl, br] of blist) {
        for (const [al, ar] of ea) {
          if (bl + dx < ar + gap && al < br + dx + gap) return true;
        }
      }
    }
    return false;
  }


  // ---- contour packing ---------------------------------------------------
  // A packed block: { pos: Map(cluster -> left), ext: Map(row -> [[left, right], ...]) }
  // Each row keeps its separate occupied intervals, so gaps inside a block stay usable.
  function clusterExtent(cluster, left) {
    return [left, left + ownWidth(cluster)];
  }

  function mergeExt(target, row, left, right) {
    const list = target.get(row);
    if (!list) target.set(row, [[left, right]]);
    else list.push([left, right]);
  }

  function rowBounds(list) {
    return [Math.min(...list.map((e) => e[0])), Math.max(...list.map((e) => e[1]))];
  }

  function shiftBlock(block, dx) {
    if (!dx) return block;
    const pos = new Map();
    for (const [cluster, left] of block.pos) pos.set(cluster, left + dx);
    const ext = new Map();
    for (const [row, list] of block.ext) ext.set(row, list.map(([l, r]) => [l + dx, r + dx]));
    return { pos, ext };
  }

  function combineBlocks(blocks) {
    const pos = new Map();
    const ext = new Map();
    for (const block of blocks) {
      for (const [cluster, left] of block.pos) pos.set(cluster, left);
      for (const [row, list] of block.ext) for (const [l, r] of list) mergeExt(ext, row, l, r);
    }
    return { pos, ext };
  }

  /** Smallest dx (>= -Infinity) so that moving `next` by dx keeps it clear of `acc`, scanning rows. */
  function separation(acc, next, gap) {
    let dx = -Infinity;
    for (const [row, nlist] of next.ext) {
      const a = acc.ext.get(row);
      if (!a) continue;
      const nl = Math.min(...nlist.map((e) => e[0]));
      dx = Math.max(dx, rowBounds(a)[1] + gap - nl);
    }
    return dx === -Infinity ? 0 : dx;
  }

  function packSequence(blocks, gap) {
    const placed = [];
    let acc = null;
    for (const block of blocks) {
      if (!acc) {
        placed.push(block);
        acc = block;
        continue;
      }
      const dx = separation(acc, block, gap);
      const moved = shiftBlock(block, dx);
      placed.push(moved);
      acc = combineBlocks([acc, moved]);
    }
    return combineBlocks(placed);
  }

  const blockMemo = new Map();
  const sidecarDone = new Set();
  const laidOutSide = new Set();
  function layoutCluster(cluster) {
    if (blockMemo.has(cluster)) return blockMemo.get(cluster);
    const own = ownWidth(cluster);
    const groupBlocks = [];
    for (const group of cluster.groups) {
      if (!group.kids.length) continue;
      const kidBlocks = group.kids.map((kid) => layoutCluster(kid));
      const packed = packSequence(kidBlocks, BRANCH_GAP);
      // Anchor: middle of the children's own cards (the child who carries the line, for couples).
      const anchors = group.kids.map((kid) => packed.pos.get(kid) + kid.order.indexOf(kid.anchor) * (CARD_W + SPOUSE_GAP) + CARD_W / 2);
      const anchorMid = (Math.min(...anchors) + Math.max(...anchors)) / 2;
      groupBlocks.push({ group, packed, anchorMid });
    }

    let result;
    if (!groupBlocks.length) {
      const ext = new Map();
      ext.set(cluster.row, [[0, own]]);
      result = { pos: new Map([[cluster, 0]]), ext };
    } else {
      // Lay the child groups side by side.
      const packedGroups = packSequence(groupBlocks.map((g) => g.packed), BRANCH_GAP);
      // Work out where each group ended up, to find where the couple should sit.
      const groupShifts = groupBlocks.map((g) => {
        const first = g.packed.pos.entries().next().value;
        return packedGroups.pos.get(first[0]) - first[1];
      });
      const mids = groupBlocks.map((g, i) => g.anchorMid + groupShifts[i]);

      // Desired left edge of the couple.
      let desired;
      if (cluster.members.length <= 2 || groupBlocks.length === 1) {
        const mid = (Math.min(...mids) + Math.max(...mids)) / 2;
        desired = mid - own / 2;
      } else {
        // Person with two spouses: put each marriage's children under that marriage.
        const wants = [];
        groupBlocks.forEach((g, i) => {
          const [a, b] = g.group.pair;
          if (b == null) return;
          const ia = cluster.order.indexOf(a);
          const ib = cluster.order.indexOf(b);
          const pairMid = ((ia + ib) / 2) * (CARD_W + SPOUSE_GAP) + CARD_W / 2;
          wants.push(mids[i] - pairMid);
        });
        desired = wants.length ? wants.reduce((s, v) => s + v, 0) / wants.length : (Math.min(...mids) + Math.max(...mids)) / 2 - own / 2;
      }

      const kidsExt = packedGroups.ext;
      const pos = new Map(packedGroups.pos);
      const ext = new Map();
      for (const [row, list] of kidsExt) ext.set(row, list.map((e) => e.slice()));

      // Keep the couple clear of anything already on its row (children are lower, so normally free).
      const onRow = ext.get(cluster.row);
      let left = desired;
      if (onRow) {
        // try desired; otherwise nearest free spot
        const clear = (c) => onRow.every(([l, r]) => c + own + BRANCH_GAP <= l || c >= r + BRANCH_GAP);
        const candidates = [desired];
        for (const [l, r] of onRow) candidates.push(r + BRANCH_GAP, l - BRANCH_GAP - own);
        candidates.sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired));
        left = candidates.find(clear) ?? desired;
      }
      pos.set(cluster, left);
      mergeExt(ext, cluster.row, left, left + own);
      result = { pos, ext };
    }
    blockMemo.set(cluster, result);
    return result;
  }

  // Families joined by an "other parent" link are packed beside the couple
  // they married into, before the couple's own parents are laid out, so the
  // rows above make room for them and the link stays short.
  function attachSidecars(cluster, base) {
    const entries = (attachments.get(cluster) || []).filter((entry) => !sidecarDone.has(entry.root));
    if (!entries.length) return base;
    const block = { pos: new Map(base.pos), ext: new Map([...base.ext].map(([r, e]) => [r, e.map((iv) => iv.slice())])) };
    for (const entry of entries) {
      if (sidecarDone.has(entry.root)) continue;
      sidecarDone.add(entry.root);
      laidOutSide.add(entry.root);
      const side = layoutCluster(entry.root);
      const hostLeft = block.pos.get(cluster);
      let desiredSum = 0;
      for (const link of entry.links) {
        const pc = clusterOf.get(link.parents[0]);
        const parentMid = centreOfMembers(pc, side.pos.get(pc), link.parents);
        const childMid = centreOfMembers(cluster, hostLeft, [link.child]);
        desiredSum += childMid - parentMid;
      }
      const desired = desiredSum / entry.links.length;
      const partnerIndex = cluster.order.indexOf(entry.links[0].child);
      const preferLeft = partnerIndex === 0 && cluster.order.length > 1;
      let dx = desired;
      if (blocksCollide(block, side, desired, BRANCH_GAP)) {
        dx = null;
        for (let step = 4; step < 60000 && dx == null; step += 4) {
          const first = preferLeft ? desired - step : desired + step;
          const second = preferLeft ? desired + step : desired - step;
          if (!blocksCollide(block, side, first, BRANCH_GAP)) dx = first;
          else if (!blocksCollide(block, side, second, BRANCH_GAP)) dx = second;
        }
        if (dx == null) dx = desired;
      }
      const moved = shiftBlock(side, dx);
      for (const [c, left] of moved.pos) block.pos.set(c, left);
      for (const [row, list] of moved.ext) for (const [l, r] of list) mergeExt(block.ext, row, l, r);
    }
    return block;
  }

  function blockMinLeftOf(block) {
    return Math.min(...[...block.ext.values()].map((list) => rowBounds(list)[0]));
  }

  // ---- place the trees ---------------------------------------------------
  const occ = new Map();
  function occupyBlock(block, dx) {
    for (const [row, list] of block.ext) {
      if (!occ.has(row)) occ.set(row, []);
      for (const [l, r] of list) occ.get(row).push([l + dx, r + dx]);
    }
  }
  function fitsAt(block, dx, gap) {
    for (const [row, list] of block.ext) {
      const o = occ.get(row);
      if (!o) continue;
      for (const [bl, br] of list) {
        for (const [al, ar] of o) {
          if (bl + dx < ar + gap && al < br + dx + gap) return false;
        }
      }
    }
    return true;
  }
  function nearestShift(block, desired, gap, preferLeft) {
    if (fitsAt(block, desired, gap)) return desired;
    // A free spot always exists flush against an occupied edge, so only those need checking.
    const cands = [];
    for (const [row, list] of block.ext) {
      const o = occ.get(row);
      if (!o) continue;
      for (const [bl, br] of list) {
        for (const [al, ar] of o) {
          cands.push(ar + gap - bl);
          cands.push(al - gap - br);
        }
      }
    }
    cands.sort((p, q) => {
      const dp = Math.abs(p - desired);
      const dq = Math.abs(q - desired);
      if (Math.abs(dp - dq) > 0.01) return dp - dq;
      const leftFirst = preferLeft ? p - q : q - p;
      return leftFirst;
    });
    for (const dx of cands) if (fitsAt(block, dx, gap)) return dx;
    return desired;
  }

  const positions = {};
  const placedAt = new Map();
  function commit(block, dx) {
    for (const [cluster, left] of block.pos) {
      placedAt.set(cluster, left + dx);
      cluster.order.forEach((id, index) => {
        positions[id] = { x: left + dx + index * (CARD_W + SPOUSE_GAP), y: PAD + gen.get(id) * ROW_STEP };
      });
    }
    occupyBlock(block, dx);
  }
  function centreOf(cluster, ids) {
    const left = placedAt.get(cluster);
    const xs = ids.map((id) => cluster.order.indexOf(id)).filter((i) => i >= 0)
      .map((i) => left + i * (CARD_W + SPOUSE_GAP) + CARD_W / 2);
    return xs.reduce((s, v) => s + v, 0) / xs.length;
  }

  const laidOut = new Set();
  const mainRoot = main || roots[0];
  if (mainRoot) {
    laidOut.add(mainRoot);
    const block = layoutCluster(mainRoot);
    commit(block, PAD - blockMinLeftOf(block));
  }

  const sequence = [];
  const jobs = [];
  for (const [host, entries] of attachments) for (const entry of entries) jobs.push({ host, entry });
  jobs.sort((a, b) => b.host.row - a.host.row);
  for (const { host, entry } of jobs) {
    if (laidOut.has(entry.root)) continue;
    laidOut.add(entry.root);
    const block = layoutCluster(entry.root);
    let sum = 0;
    for (const link of entry.links) {
      const pc = clusterOf.get(link.parents[0]);
      const parentMid = centreOfMembers(pc, block.pos.get(pc), link.parents);
      const childMid = centreOf(host, [link.child]);
      sum += childMid - parentMid;
    }
    const desired = sum / entry.links.length;
    const partnerIndex = host.order.indexOf(entry.links[0].child);
    const preferLeft = partnerIndex === 0 && host.order.length > 1;
    const dx = nearestShift(block, desired, BRANCH_GAP, preferLeft);
    sequence.push({ root: entry.root, block, dx, host, links: entry.links, preferLeft });
    commit(block, dx);
  }

  for (const root of clusters) {
    if (root.origin !== root || laidOut.has(root)) continue;
    laidOut.add(root);
    const block = layoutCluster(root);
    const rightEdge = Math.max(...[...occ.values()].flat().map(([, r]) => r));
    const dx = nearestShift(block, rightEdge + FAMILY_GAP - blockMinLeftOf(block), FAMILY_GAP, false);
    commit(block, dx);
  }

  function fitsCheck() {
    const rows = new Map();
    for (const pos of Object.values(positions)) {
      const row = Math.round(pos.y);
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(pos.x);
    }
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i += 1) if (xs[i] - xs[i - 1] < CARD_W - 0.5) return false;
    }
    return true;
  }

  // ---- pull the other-parent families closer -------------------------------
  // Try moving each joined family, then lay the families placed after it out
  // again, and keep the arrangement whose other-parent links are shortest.
  if (sequence.length) {
    const basePositions = () => {
      const saved = {};
      for (const [id, pos] of Object.entries(positions)) saved[id] = { ...pos };
      return saved;
    };
    const restore = (saved) => {
      for (const id of Object.keys(positions)) delete positions[id];
      for (const [id, pos] of Object.entries(saved)) positions[id] = { ...pos };
    };
    const rebuildOcc = () => {
      occ.clear();
      for (const pos of Object.values(positions)) {
        const row = Math.round((pos.y - PAD) / ROW_STEP);
        if (!occ.has(row)) occ.set(row, []);
        occ.get(row).push([pos.x, pos.x + CARD_W]);
      }
    };
    const removeMembers = (block) => {
      for (const c of block.pos.keys()) for (const id of c.members) delete positions[id];
    };
    const desiredFor = (step) => {
      let sum = 0;
      let n = 0;
      for (const link of step.links) {
        const pc = clusterOf.get(link.parents[0]);
        if (!step.block.pos.has(pc) || !positions[link.child]) continue;
        const parentMid = centreOfMembers(pc, step.block.pos.get(pc), link.parents);
        const host = clusterOf.get(link.child);
        const childMid = positions[link.child].x + CARD_W / 2;
        sum += childMid - parentMid;
        n += 1;
      }
      return n ? sum / n : 0;
    };
    const score = () => {
      let tot = 0;
      for (const l of crossLinks) {
        const a = positions[l.parents[0]];
        const b = positions[l.parents[1]];
        const c = positions[l.child];
        if (a && b && c) tot += Math.abs(c.x - (a.x + b.x) / 2);
      }
      const xs = Object.values(positions).map((q) => q.x);
      const width = Math.max(...xs) - Math.min(...xs) + CARD_W;
      return tot + width * 0.25;
    };
    const replayFrom = (index, forcedDx) => {
      for (let k = index; k < sequence.length; k += 1) removeMembers(sequence[k].block);
      rebuildOcc();
      for (let k = index; k < sequence.length; k += 1) {
        const step = sequence[k];
        let dx;
        if (k === index && forcedDx != null) dx = forcedDx;
        else dx = nearestShift(step.block, desiredFor(step), BRANCH_GAP, step.preferLeft);
        commit(step.block, dx);
        step.dx = dx;
      }
    };
    let bestScore = score();
    let bestSaved = basePositions();
    let bestDxs = sequence.map((s) => s.dx);
    for (let pass = 0; pass < 3; pass += 1) {
      let improved = false;
      for (let index = 0; index < sequence.length; index += 1) {
        const step = sequence[index];
        const startDx = step.dx;
        let localBest = null;
        const candidates = new Set();
        for (const c of step.block.pos.keys()) {
          for (const id of c.members) {
            const pos = positions[id];
            if (!pos) continue;
            const row = Math.round((pos.y - PAD) / ROW_STEP);
            for (const [l, r] of occ.get(row) || []) {
              candidates.add(Math.round(r + BRANCH_GAP - pos.x + startDx));
              candidates.add(Math.round(l - BRANCH_GAP - CARD_W - pos.x + startDx));
            }
          }
        }
        // include the placement that lines the family up with its partner
        candidates.add(Math.round(desiredFor(step)));
        const want = desiredFor(step);
        const near = [...candidates].sort((p, q) => Math.abs(p - want) - Math.abs(q - want)).slice(0, 80);
        for (const dx of near) {
          if (dx === startDx) continue;
          // keep the earlier families as they are
          restore(bestSaved);
          sequence.forEach((s, i) => { s.dx = bestDxs[i]; });
          replayFrom(index, dx);
          if (!fitsCheck()) continue;
          const sc = score();
          if (sc < bestScore - 1 && (!localBest || sc < localBest.sc)) {
            localBest = { sc, saved: basePositions(), dxs: sequence.map((s) => s.dx) };
          }
        }
        if (localBest) {
          bestScore = localBest.sc;
          bestSaved = localBest.saved;
          bestDxs = localBest.dxs;
          improved = true;
        }
      }
      if (!improved) break;
    }
    restore(bestSaved);
  }

  // Normalise so the leftmost card starts at PAD.
  const leftMost = Math.min(...Object.values(positions).map((p) => p.x));
  for (const p of Object.values(positions)) p.x += PAD - leftMost;

  const spousePairs = [];
  for (const cluster of clusters) {
    const ordered = cluster.order;
    for (let index = 0; index < ordered.length - 1; index += 1) {
      const a = ordered[index];
      const b = ordered[index + 1];
      if (spousesOf(a).includes(b)) spousePairs.push([a, b]);
    }
  }

  let width = PAD;
  let height = PAD;
  for (const position of Object.values(positions)) {
    width = Math.max(width, position.x + CARD_W + PAD);
    height = Math.max(height, position.y + CARD_H + PAD);
  }

  // The oldest generation on the top row; the chart opens centred on it.
  const topIds = Object.keys(positions).filter((id) => Math.abs(positions[id].y - PAD) < 1);
  const homeId = topIds.includes(MAIN_ROOT_ID)
    ? MAIN_ROOT_ID
    : topIds[0] || people.find((person) => !person.living)?.id || people[0]?.id;

  return {
    positions,
    spousePairs,
    childLinks,
    crossLinks,
    width,
    height,
    homeId,
    topIds,
    rows: Object.fromEntries(gen),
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
