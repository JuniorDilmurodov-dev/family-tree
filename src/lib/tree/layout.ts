// Lays out a family tree: one row per generation, husband and wife side by
// side, children centred under their parents. Returns node positions and the
// connecting lines as SVG paths.

import { FamilyGraph, pairKey, type Gender } from "./graph";

export const NODE_W = 116;
export const NODE_H = 148;
/** Centre of the photo circle, measured from the top of a node. */
export const PHOTO_Y = 42;
const SPOUSE_GAP = 28;
const UNIT_GAP = 36;
const ROW_H = NODE_H + 96;

export type LayoutInput = {
  graph: FamilyGraph;
  visible: Set<string>;
  root: string;
  gender: (id: string) => Gender;
  /** Sort key for brothers and sisters (birth date), oldest first. */
  order: (id: string) => string;
};

export type LayoutNode = { id: string; x: number; y: number };
export type LayoutLine = { d: string; dashed?: boolean };

type Unit = { members: string[]; gen: number; x: number; width: number };

export function layoutTree({ graph, visible, root, gender, order }: LayoutInput) {
  // 1. Generation of each person: parents one row up, spouses on the same row.
  const gen = new Map<string, number>();
  const queue: string[] = [];
  const start = (id: string) => {
    gen.set(id, 0);
    queue.push(id);
  };
  if (visible.has(root)) start(root);
  const visit = () => {
    while (queue.length) {
      const id = queue.shift()!;
      const g = gen.get(id)!;
      const step = (other: string, dg: number) => {
        if (visible.has(other) && !gen.has(other)) {
          gen.set(other, g + dg);
          queue.push(other);
        }
      };
      for (const s of graph.spouses(id)) step(s, 0);
      for (const p of graph.parents(id)) step(p, -1);
      for (const c of graph.children(id)) step(c, 1);
    }
  };
  visit();
  for (const id of visible) {
    if (!gen.has(id)) {
      start(id);
      visit();
    }
  }

  // 2. Units: married people on the same row stay together.
  const unitOf = new Map<string, Unit>();
  const units: Unit[] = [];
  for (const id of [...visible].sort((a, b) => order(a).localeCompare(order(b)))) {
    if (unitOf.has(id)) continue;
    const g = gen.get(id)!;
    const members: string[] = [];
    const stack = [id];
    while (stack.length) {
      const x = stack.pop()!;
      if (members.includes(x)) continue;
      members.push(x);
      for (const s of graph.spouses(x)) if (visible.has(s) && gen.get(s) === g) stack.push(s);
    }
    const unit: Unit = { members: arrangeCouple(members, graph, gender), gen: g, x: 0, width: 0 };
    unit.width = unit.members.length * NODE_W + (unit.members.length - 1) * SPOUSE_GAP;
    for (const m of unit.members) unitOf.set(m, unit);
    units.push(unit);
  }

  const gens = [...new Set(units.map((u) => u.gen))].sort((a, b) => a - b);
  const rows = new Map<number, Unit[]>(gens.map((g) => [g, units.filter((u) => u.gen === g)]));

  const memberX = (id: string) => {
    const u = unitOf.get(id)!;
    return u.x + u.members.indexOf(id) * (NODE_W + SPOUSE_GAP) + NODE_W / 2;
  };
  const center = (u: Unit) => u.x + u.width / 2;

  /** Where a unit would like to be, judged by its members' parents (or children). */
  const wish = (u: Unit, by: "parents" | "children"): number | null => {
    const xs: number[] = [];
    for (const m of u.members) {
      const rel = by === "parents" ? graph.parents(m) : graph.children(m);
      const seen = rel.filter((r) => visible.has(r) && gen.get(r) === u.gen + (by === "parents" ? -1 : 1));
      if (!seen.length) continue;
      const mean = seen.reduce((s, r) => s + memberX(r), 0) / seen.length;
      // Shift so that this member (not the unit's centre) lands on the target.
      xs.push(mean - (memberX(m) - center(u)));
    }
    if (!xs.length) return null;
    return xs.reduce((s, v) => s + v, 0) / xs.length;
  };

  const place = (row: Unit[], desired: (u: Unit) => number) => {
    const wanted = new Map(row.map((u) => [u, desired(u)]));
    row.sort((a, b) => wanted.get(a)! - wanted.get(b)! || center(a) - center(b));
    packRow(row, row.map((u) => wanted.get(u)! - u.width / 2));
  };

  // 3. Initial placement, then alternate: children under parents, parents over children.
  for (const g of gens) {
    const row = rows.get(g)!;
    let x = 0;
    for (const u of row) {
      u.x = x;
      x += u.width + UNIT_GAP;
    }
  }
  for (const g of gens) {
    const row = rows.get(g)!;
    place(row, (u) => wish(u, "parents") ?? center(u));
  }
  for (let i = 0; i < 12; i++) {
    for (const g of [...gens].reverse()) place(rows.get(g)!, (u) => wish(u, "children") ?? center(u));
    for (const g of gens) place(rows.get(g)!, (u) => wish(u, "parents") ?? center(u));
  }

  // 4. Positions.
  const minGen = gens[0] ?? 0;
  const nodes: LayoutNode[] = [];
  for (const u of units) {
    u.members.forEach((m, i) => {
      nodes.push({ id: m, x: u.x + i * (NODE_W + SPOUSE_GAP), y: (u.gen - minGen) * ROW_H });
    });
  }
  const pos = new Map(nodes.map((n) => [n.id, n]));

  // 5. Lines.
  const lines: LayoutLine[] = [];
  for (const u of units) {
    for (let i = 0; i + 1 < u.members.length; i++) {
      const a = pos.get(u.members[i])!;
      const b = pos.get(u.members[i + 1])!;
      if (!graph.spouses(a.id).includes(b.id)) continue;
      const y = a.y + PHOTO_Y;
      lines.push({
        d: `M${a.x + NODE_W} ${y}H${b.x}`,
        dashed: graph.endedMarriages.has(pairKey(a.id, b.id)),
      });
    }
  }

  const groups = new Map<string, string[]>();
  for (const id of visible) {
    const ps = graph.parents(id).filter((p) => visible.has(p) && gen.get(p)! < gen.get(id)!);
    if (!ps.length) continue;
    const key = ps.sort().join("|");
    groups.set(key, [...(groups.get(key) ?? []), id]);
  }
  let busIndex = 0;
  for (const [key, kids] of groups) {
    const ps = key.split("|").map((p) => pos.get(p)!);
    let ox: number;
    let oy: number;
    const adjacentCouple =
      ps.length === 2 &&
      ps[0].y === ps[1].y &&
      Math.abs(ps[0].x - ps[1].x) === NODE_W + SPOUSE_GAP;
    if (adjacentCouple) {
      ox = (ps[0].x + ps[1].x) / 2 + NODE_W / 2;
      oy = ps[0].y + PHOTO_Y;
    } else {
      ox = ps.reduce((s, p) => s + p.x + NODE_W / 2, 0) / ps.length;
      oy = Math.max(...ps.map((p) => p.y)) + NODE_H;
    }
    const ks = kids.map((k) => pos.get(k)!);
    const childTop = Math.min(...ks.map((k) => k.y));
    const busY = childTop - 26 - (busIndex++ % 3) * 10;
    const xs = ks.map((k) => k.x + NODE_W / 2);
    const left = Math.min(ox, ...xs);
    const right = Math.max(ox, ...xs);
    let d = `M${ox} ${oy}V${busY}`;
    if (right > left) d += `M${left} ${busY}H${right}`;
    for (const k of ks) d += `M${k.x + NODE_W / 2} ${busY}V${k.y}`;
    lines.push({ d });
  }

  return { nodes, lines };
}

/** Husband on the left, wife on the right; someone with several spouses in the middle. */
function arrangeCouple(members: string[], graph: FamilyGraph, gender: (id: string) => Gender) {
  if (members.length === 1) return members;
  if (members.length === 2) {
    const [a, b] = members;
    return gender(a) === "female" && gender(b) !== "female" ? [b, a] : [a, b];
  }
  const inUnit = (id: string) => graph.spouses(id).filter((s) => members.includes(s)).length;
  const hub = [...members].sort((a, b) => inUnit(b) - inUnit(a))[0];
  const rest = members.filter((m) => m !== hub);
  const half = Math.floor(rest.length / 2);
  return [...rest.slice(0, half), hub, ...rest.slice(half)];
}

/**
 * Put units as close as possible to where they want to be, in the given order,
 * without overlapping (isotonic regression, "pool adjacent violators").
 */
function packRow(row: Unit[], wantedLeft: number[]) {
  const n = row.length;
  if (!n) return;
  const offset: number[] = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    offset.push(acc);
    acc += row[i].width + UNIT_GAP;
  }
  const blocks: { sum: number; count: number }[] = [];
  for (let i = 0; i < n; i++) {
    blocks.push({ sum: wantedLeft[i] - offset[i], count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.count <= last.sum / last.count) break;
      prev.sum += last.sum;
      prev.count += last.count;
      blocks.pop();
    }
  }
  let i = 0;
  for (const b of blocks) {
    const v = b.sum / b.count;
    for (let k = 0; k < b.count; k++, i++) row[i].x = v + offset[i];
  }
}
