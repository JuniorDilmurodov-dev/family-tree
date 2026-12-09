// Plain helpers over the family's people and relationships. No React, no
// database: the same code runs on the server (person card) and in the browser
// (tree view).

export type Gender = "male" | "female" | null;

export type Rel = {
  id: string;
  kind: "parent" | "spouse";
  /** parent: a is the parent of b. spouse: a and b are married. */
  a: string;
  b: string;
  ended?: boolean;
};

export class FamilyGraph {
  readonly parentsOf = new Map<string, string[]>();
  readonly childrenOf = new Map<string, string[]>();
  readonly spousesOf = new Map<string, string[]>();
  readonly endedMarriages = new Set<string>();

  readonly ids: string[];

  constructor(ids: string[], rels: Rel[]) {
    this.ids = ids;
    const known = new Set(ids);
    for (const r of rels) {
      if (!known.has(r.a) || !known.has(r.b)) continue;
      if (r.kind === "parent") {
        push(this.parentsOf, r.b, r.a);
        push(this.childrenOf, r.a, r.b);
      } else {
        push(this.spousesOf, r.a, r.b);
        push(this.spousesOf, r.b, r.a);
        if (r.ended) this.endedMarriages.add(pairKey(r.a, r.b));
      }
    }
  }

  parents(id: string) {
    return this.parentsOf.get(id) ?? [];
  }
  children(id: string) {
    return this.childrenOf.get(id) ?? [];
  }
  spouses(id: string) {
    return this.spousesOf.get(id) ?? [];
  }

  /** People who share at least one parent with `id`. */
  siblings(id: string): string[] {
    const out = new Set<string>();
    for (const p of this.parents(id)) for (const c of this.children(p)) if (c !== id) out.add(c);
    return [...out];
  }

  ancestors(id: string): Set<string> {
    const out = new Set<string>();
    const stack = [...this.parents(id)];
    while (stack.length) {
      const p = stack.pop()!;
      if (out.has(p)) continue;
      out.add(p);
      stack.push(...this.parents(p));
    }
    return out;
  }

  descendants(id: string): Set<string> {
    const out = new Set<string>();
    const stack = [...this.children(id)];
    while (stack.length) {
      const c = stack.pop()!;
      if (out.has(c)) continue;
      out.add(c);
      stack.push(...this.children(c));
    }
    return out;
  }

  /** `id`, all their ancestors, and every descendant of those: the blood family. */
  bloodFamily(id: string): Set<string> {
    const top = this.ancestors(id);
    top.add(id);
    const out = new Set(top);
    for (const a of top) for (const d of this.descendants(a)) out.add(d);
    return out;
  }
}

export function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function push(map: Map<string, string[]>, key: string, value: string) {
  const list = map.get(key);
  if (list) {
    if (!list.includes(value)) list.push(value);
  } else map.set(key, [value]);
}

/**
 * Who the tree shows: the blood family of `root` and of every expanded person,
 * plus the husbands and wives of everyone in it. A husband's or wife's own
 * parents and siblings stay hidden until that person is expanded.
 */
export function visiblePeople(graph: FamilyGraph, root: string, expanded: Iterable<string>) {
  const core = new Set<string>();
  const queue = [root, ...expanded];
  const seen = new Set<string>();
  while (queue.length) {
    const x = queue.shift()!;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const id of graph.bloodFamily(x)) core.add(id);
  }
  const visible = new Set(core);
  for (const id of core) {
    for (const s of graph.spouses(id)) visible.add(s);
    // The other parent of a child, even if the two never married.
    for (const c of graph.children(id)) for (const p of graph.parents(c)) visible.add(p);
  }
  return { visible, core };
}

/** True when expanding `id` would show more people. */
export function hasHiddenFamily(graph: FamilyGraph, id: string, visible: Set<string>) {
  for (const x of graph.bloodFamily(id)) if (!visible.has(x)) return true;
  return false;
}
