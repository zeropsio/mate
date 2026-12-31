/**
 * Two people's changes to one page of HTML, a screen or a component, put together element by
 * element: each side's own words, looks, additions, removals and moves since the text both began
 * with. Where both changed the very same thing the second text stands and the clash is named, so
 * whoever lost it can be told. Null where the two are too far apart to be one page any more.
 */
import type { NodeId, ScreenNode, TextRange } from "./model.ts";
import { SET_TAG } from "./parts.ts";
import { followNodes, readScreenSource, type ScreenSource } from "./tree.ts";

/** One thing both sides changed, each their own way. */
export interface PageClash {
  /** What the element is called on every surface, and its tag. */
  readonly label: string;
  readonly tag: string;
  readonly of: "words" | "look" | "place" | "settings";
  /** The first text took it away and the second changed it, so it stands. */
  readonly removal?: true;
}

export interface PageMerge {
  readonly text: string;
  readonly clashes: ReadonlyArray<PageClash>;
}

/** Past this share of the page replaced by one side the two are two pages, not two edits of one. */
const REPLACED_AT_MOST = 0.4;

interface Side {
  readonly text: string;
  readonly source: ScreenSource;
  readonly node: (id: NodeId) => ScreenNode;
  /** Each element of the base in this text, and back. */
  readonly of: ReadonlyMap<NodeId, NodeId>;
  readonly from: ReadonlyMap<NodeId, NodeId>;
}

const cut = (text: string, [from, to]: TextRange) => text.slice(from, to);

/** An element's text without the page's indentation, which a move rewrites. */
const plain = (text: string, node: ScreenNode) => cut(text, node.range).replace(/\s+/gu, " ");

/** How much of the words of two texts is the same, 0 to 1. */
export function alike(one: string, two: string): number {
  const words = (html: string) =>
    new Set(
      html
        .replace(/<[^>]*>/gu, " ")
        .split(/\s+/u)
        .filter((word) => word !== ""),
    );
  const [a, b] = [words(one), words(two)];
  const both = [...a].filter((word) => b.has(word)).length;
  return both === 0 ? 0 : both / (a.size + b.size - both);
}

/** Half its words still there: the same element (or page) moved and written in, not another one. */
export const SAME_ELEMENT = 0.5;

/**
 * Every element of `before` found in `after`: as a selection follows it, then by its place among
 * its siblings, then moved and written in.
 */
function match(
  before: ScreenSource,
  beforeText: string,
  after: ScreenSource,
  afterText: string,
): ReadonlyMap<NodeId, NodeId> {
  const [a, b] = [before.tree.nodes, after.tree.nodes];
  const found = new Map<NodeId, NodeId>([[before.tree.body, after.tree.body]]);
  const taken = new Set(found.values());
  const pair = (one: NodeId, two: NodeId) => {
    if (found.has(one) || taken.has(two)) return;
    found.set(one, two);
    taken.add(two);
  };

  for (const [id, there] of followNodes(before.tree, after.tree, [...a.keys()])) pair(id, there);

  const moved = (id: NodeId, node: ScreenNode) => {
    if (found.has(id)) return;
    const text = plain(beforeText, node);
    const [best] = [...b.values()]
      .filter((one) => one.tag === node.tag && !taken.has(one.id))
      .map((one) => ({ id: one.id, much: alike(text, plain(afterText, one)) }))
      .filter(({ much }) => much >= SAME_ELEMENT)
      .toSorted((x, y) => y.much - x.much);
    if (best !== undefined) pair(id, best.id);
  };

  for (const [id, node] of a) {
    const other = found.get(id);
    if (other === undefined) continue;
    const mine = node.children;
    const theirs = b.get(other)!.children;
    // Changed where it stands, with what it holds: unfound children pair up by tag and order
    // between the siblings that were found.
    let from = 0;
    for (let at = 0; at <= mine.length; at++) {
      const anchor = at < mine.length ? found.get(mine[at]!) : undefined;
      const to =
        at === mine.length ? theirs.length : anchor === undefined ? -1 : theirs.indexOf(anchor);
      if (to < from) continue;
      let start = at;
      while (start > 0 && !found.has(mine[start - 1]!)) start--;
      const loose = mine.slice(start, at).filter((child) => !found.has(child));
      const free = theirs.slice(from, to).filter((child) => !taken.has(child));
      for (const tag of new Set(loose.map((child) => a.get(child)!.tag))) {
        const one = loose.filter((child) => a.get(child)!.tag === tag);
        const two = free.filter((child) => b.get(child)!.tag === tag);
        if (one.length === two.length) one.forEach((child, index) => pair(child, two[index]!));
      }
      from = to + 1;
    }
    for (const child of mine) moved(child, a.get(child)!);
  }
  return found;
}

function sideOf(base: ScreenSource, baseText: string, text: string): Side {
  const source = readScreenSource(text);
  const of = match(base, baseText, source, text);
  return {
    text,
    source,
    node: (id) => source.tree.nodes.get(id)!,
    of,
    from: new Map([...of].map(([before, after]) => [after, before])),
  };
}

/** The stretch of `after` that differs from `before`, between their common start and end. */
function changed(before: string, after: string) {
  let start = 0;
  const shorter = Math.min(before.length, after.length);
  while (start < shorter && before[start] === after[start]) start++;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end])
    end++;
  return { from: start, to: before.length - end, put: after.slice(start, after.length - end) };
}

/** One text two sides changed at two places apart; null where the places meet. */
function joinText(base: string, one: string, two: string): string | null {
  const [a, b] = [changed(base, one), changed(base, two)];
  if (a.to < b.from)
    return base.slice(0, a.from) + a.put + base.slice(a.to, b.from) + b.put + base.slice(b.to);
  if (b.to < a.from)
    return base.slice(0, b.from) + b.put + base.slice(b.to, a.from) + a.put + base.slice(a.to);
  return null;
}

/** What a class sets, roughly: `md:p-6` and `md:p-8` set the same thing, `text-lg` and `flex` do not. */
const familyOf = (name: string) => name.replace(/-(?:\[[^\]]*\]|[^-:[\]]*)$/u, "");

/** Three sides of a class list, each name by itself. */
function joinClasses(base: string, ours: string, theirs: string) {
  const names = (value: string) => value.split(/\s+/u).filter((name) => name !== "");
  const [before, mine, saved] = [names(base), names(ours), names(theirs)];
  const gone = before.filter((name) => !mine.includes(name));
  const lost = new Set(before.filter((name) => !saved.includes(name)));
  const added = mine.filter((name) => !before.includes(name) && !saved.includes(name));
  const theirAdded = saved.filter((name) => !before.includes(name) && !mine.includes(name));
  // Both put another value where one stood: theirs stands.
  const met = added.filter((name) =>
    theirAdded.some(
      (other) =>
        familyOf(other) === familyOf(name) &&
        gone.some((old) => familyOf(old) === familyOf(name) && lost.has(old)),
    ),
  );
  const value = [
    ...saved.filter((name) => !gone.includes(name)),
    ...added.filter((name) => !met.includes(name)),
  ].join(" ");
  return { value, clash: met.length > 0 };
}

/** Three sides of a `style`, each property by itself. */
function joinDeclarations(base: string, ours: string, theirs: string) {
  const read = (value: string) => {
    const found = new Map<string, string>();
    for (const part of value.split(/;(?![^(]*\))/u)) {
      const at = part.indexOf(":");
      if (at > 0) found.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    }
    return found;
  };
  const [before, mine, next] = [read(base), read(ours), read(theirs)];
  let clash = false;
  for (const name of new Set([...before.keys(), ...mine.keys()])) {
    const [was, wanted, stands] = [before.get(name), mine.get(name), next.get(name)];
    if (wanted === was || wanted === stands) continue;
    if (stands !== was) {
      clash = true;
      continue;
    }
    if (wanted === undefined) next.delete(name);
    else next.set(name, wanted);
  }
  return { value: [...next].map(([name, value]) => `${name}: ${value}`).join("; "), clash };
}

/** The fewest that were moved to make `after` of `before`, both the same elements in two orders. */
function movedIn(before: ReadonlyArray<string>, after: ReadonlyArray<string>): Set<string> {
  const placeOf = new Map(before.map((key, at) => [key, at]));
  // The longest run that kept its order stayed; every other one was moved.
  const runs: Array<{ readonly length: number; readonly from: number }> = [];
  for (const [at, key] of after.entries()) {
    let best = { length: 1, from: -1 };
    for (let from = 0; from < at; from++)
      if (placeOf.get(after[from]!)! < placeOf.get(key)! && runs[from]!.length >= best.length)
        best = { length: runs[from]!.length + 1, from };
    runs.push(best);
  }
  const moved = new Set(before);
  let at = runs.reduce((best, run, index) => (run.length > runs[best]!.length ? index : best), 0);
  for (; at !== -1 && runs.length > 0; at = runs[at]!.from) moved.delete(after[at]!);
  return moved;
}

/**
 * Two orders of one element's children, each side's moves by themselves: `theirs`, with what only
 * we moved put beside the neighbour we put it beside. What both moved, each elsewhere, stands as
 * theirs and is in `met`.
 */
function bothMoves(
  shared: ReadonlyArray<string>,
  ours: ReadonlyArray<string>,
  theirs: ReadonlyArray<string>,
) {
  const [a, b] = [ours, theirs].map((keys) => keys.filter((key) => shared.includes(key)));
  const [mine, saved] = [movedIn(shared, a!), movedIn(shared, b!)];
  const order = [...theirs];
  const met: string[] = [];
  for (const [at, key] of ours.entries()) {
    if (!mine.has(key)) continue;
    if (saved.has(key)) {
      if (a![a!.indexOf(key) - 1] !== b![b!.indexOf(key) - 1]) met.push(key);
      continue;
    }
    const stands = (other: string) => !saved.has(other) && order.includes(other);
    const before = ours.slice(0, at).findLast(stands);
    const after = ours.slice(at + 1).find(stands);
    order.splice(order.indexOf(key), 1);
    const to =
      before !== undefined
        ? order.indexOf(before) + 1
        : after === undefined
          ? 0
          : order.indexOf(after);
    order.splice(to, 0, key);
  }
  return { order, met };
}

const escaped = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/**
 * A change to what the other side took away keeps it: work is never lost to a removal.
 * `removals: "stand"`: what the second text took away is gone all the same.
 */
export function mergePage(
  baseText: string,
  oursText: string,
  theirsText: string,
  removals: "yield" | "stand" = "yield",
): PageMerge | null {
  if (oursText === theirsText || oursText === baseText) return { text: theirsText, clashes: [] };
  if (theirsText === baseText) return { text: oursText, clashes: [] };
  const base = readScreenSource(baseText);
  const [O, T] = [sideOf(base, baseText, oursText), sideOf(base, baseText, theirsText)];
  const elements = [...base.tree.nodes.keys()];
  // A side that took elements away and put others in their place wrote another page; one that
  // only took some away, however many, changed this one.
  const replaced = (side: Side) =>
    Math.min(
      elements.filter((id) => !side.of.has(id)).length,
      side.source.tree.nodes.size - side.of.size,
    );
  if (
    elements.length === 0 ||
    Math.max(replaced(O), replaced(T)) / elements.length > REPLACED_AT_MOST
  )
    return null;

  const clashes: Array<PageClash> = [];
  const clash = (node: ScreenNode, of: PageClash["of"]) => {
    clashes.push({ label: node.label, tag: node.tag, of });
  };
  const B = (id: NodeId) => base.tree.nodes.get(id)!;
  /** Where a side put an element: the base's element its parent there is, null for a new one. */
  const parentIn = (side: Side, id: NodeId) => {
    const { parent } = side.node(side.of.get(id)!);
    return parent === null ? null : (side.from.get(parent) ?? null);
  };
  const movedBy = (side: Side, id: NodeId) =>
    side.of.has(id) && parentIn(side, id) !== B(id).parent;

  /** Elements of a side that hold something moved in from elsewhere: never taken whole unread. */
  const mixed = (side: Side) => {
    const found = new Set<NodeId>();
    for (const id of elements) {
      if (!movedBy(side, id)) continue;
      for (let at: NodeId | null = side.of.get(id)!; at !== null; at = side.node(at).parent)
        found.add(at);
    }
    return found;
  };
  const [oursMixed, theirsMixed] = [mixed(O), mixed(T)];

  const contentRange = (node: ScreenNode): TextRange => [
    node.startTag[1],
    node.endTag === null ? node.range[1] : node.endTag[0],
  ];

  /** Each element of the base written so far: one written twice means the two could not be read as one. */
  const written = new Set<NodeId>();
  let doubled = false;
  const wrote = (id: NodeId) => {
    if (written.has(id)) doubled = true;
    written.add(id);
  };
  /** An element as `side` has it, whole. */
  const whole = (side: Side, node: ScreenNode): string => {
    const id = side.from.get(node.id);
    if (id !== undefined) wrote(id);
    wholeContent(side, node);
    return cut(side.text, node.range);
  };
  /** And what it holds. */
  const wholeContent = (side: Side, node: ScreenNode): string => {
    for (const child of node.children) whole(side, side.node(child));
    return cut(side.text, contentRange(node));
  };

  const joinStartTag = (id: NodeId, o: ScreenNode, t: ScreenNode): string => {
    const [was, mine, saved] = [
      cut(baseText, B(id).startTag),
      cut(oursText, o.startTag),
      cut(theirsText, t.startTag),
    ];
    if (mine === saved || mine === was) return saved;
    if (saved === was) return mine;
    const ranges = T.source.attributeRanges.get(t.id);
    const puts: Array<{ from: number; to: number; put: string }> = [];
    let added = "";
    for (const name of new Set([...B(id).attributes.keys(), ...o.attributes.keys()])) {
      const [before, wanted, stands] = [
        B(id).attributes.get(name),
        o.attributes.get(name),
        t.attributes.get(name),
      ];
      if (wanted === before || wanted === stands) continue;
      let value = wanted;
      if (stands !== before) {
        const joined =
          wanted === undefined || stands === undefined
            ? null
            : name === "class"
              ? joinClasses(before ?? "", wanted, stands)
              : name === "style"
                ? joinDeclarations(before ?? "", wanted, stands)
                : null;
        if (joined === null || joined.clash) clash(t, "look");
        if (joined === null) continue;
        value = joined.value;
      }
      const at = ranges?.get(name);
      // Our own value as we wrote it; one put together of both is written anew.
      const written = value === wanted ? O.source.attributeRanges.get(o.id)?.get(name) : undefined;
      const put =
        value === undefined
          ? ""
          : ` ${written === undefined ? `${name}="${escaped(value)}"` : cut(oursText, written)}`;
      if (at === undefined) {
        added += put;
        continue;
      }
      // An attribute goes with the space before it, so none is left behind.
      let from = at[0] - t.startTag[0];
      while (/\s/u.test(saved[from - 1] ?? "")) from--;
      puts.push({ from, to: at[1] - t.startTag[0], put });
    }
    let text = saved;
    for (const { from, to, put } of puts.toSorted((a, b) => b.from - a.from))
      text = text.slice(0, from) + put + text.slice(to);
    return added === "" ? text : text.replace(/\s*\/?>$/u, (end) => added + end);
  };

  /** The text before each child, and after the last. */
  const gapsOf = (side: Pick<Side, "text" | "node">, node: ScreenNode) => {
    const [from, to] = contentRange(node);
    const before = new Map<NodeId, string>();
    let at = from;
    for (const child of node.children) {
      const { range } = side.node(child);
      before.set(child, side.text.slice(at, range[0]));
      at = range[1];
    }
    return { before, last: side.text.slice(at, to) };
  };
  const wordless = (gaps: ReturnType<typeof gapsOf>) =>
    [...gaps.before.values(), gaps.last].every(
      (gap) => gap.replace(/<!--[\s\S]*?-->/gu, "").trim() === "",
    );
  const asBase = { text: baseText, node: B };

  const joinContent = (id: NodeId, o: ScreenNode, t: ScreenNode): string => {
    const [was, mine, saved] = [
      cut(baseText, contentRange(B(id))),
      cut(oursText, contentRange(o)),
      cut(theirsText, contentRange(t)),
    ];
    if (mine === saved || (mine === was && !theirsMixed.has(t.id))) return wholeContent(T, t);
    if (saved === was && !oursMixed.has(o.id)) return wholeContent(O, o);
    const [oursGaps, theirsGaps] = [gapsOf(O, o), gapsOf(T, t)];
    if (
      !wordless(oursGaps) ||
      !wordless(theirsGaps) ||
      !wordless(gapsOf(asBase, B(id))) ||
      o.children.length + t.children.length === 0
    ) {
      const joined = joinText(was, mine, saved);
      if (joined === null) clash(t, "words");
      return joined ?? saved;
    }

    /** An instance's change inside it (`x-set`) by the name of what it changes; null for any other. */
    const setName = (node: ScreenNode) =>
      node.tag === SET_TAG ? (node.attributes.get("name") ?? null) : null;
    /**
     * A side's children: an instance's `x-set` by its name (two sets of one name are one, wherever
     * they stand), one of this element's own by its base name, any other by the side's.
     */
    const keyed = (side: Side, mark: string, node: ScreenNode) =>
      node.children.map((child) => {
        const from = side.from.get(child);
        const name = setName(side.node(child));
        return {
          child,
          key:
            name !== null
              ? `set:${name}`
              : from !== undefined && B(from).parent === id
                ? from
                : `${mark}${child}`,
        };
      });
    /** The base's `x-set` of a name in this element, if it had one. */
    const baseSet = (name: string) =>
      B(id).children.find((child) => setName(B(child)) === name) ?? null;
    const [ourKids, theirKids] = [keyed(O, "o:", o), keyed(T, "t:", t)];
    const shared = B(id).children.filter(
      (child) =>
        ourKids.some(({ key }) => key === child) && theirKids.some(({ key }) => key === child),
    );
    const order = (kids: ReadonlyArray<{ key: string }>) =>
      kids
        .filter(({ key }) => shared.includes(key))
        .map(({ key }) => key)
        .join();
    const [oursMoved, theirsMoved] = [
      order(ourKids) !== shared.join(),
      order(theirKids) !== shared.join(),
    ];
    const leadOurs = oursMoved && !theirsMoved;
    const [ahead, rest] = leadOurs ? [ourKids, theirKids] : [theirKids, ourKids];
    let lead = ahead;
    if (oursMoved && theirsMoved && order(ourKids) !== order(theirKids)) {
      const both = bothMoves(
        shared,
        ourKids.map(({ key }) => key),
        theirKids.map(({ key }) => key),
      );
      lead = both.order.map((key) => theirKids.find((kid) => kid.key === key)!);
      for (const key of both.met) clash(T.node(T.of.get(key)!), "place");
    }

    const texts = new Map<string, string>();
    const firstOf = new Map<string, { side: Side; child: NodeId }>();
    for (const [side, kids, gaps] of [
      [leadOurs ? O : T, lead, leadOurs ? oursGaps : theirsGaps],
      [leadOurs ? T : O, rest, leadOurs ? theirsGaps : oursGaps],
    ] as const)
      for (const { child, key } of kids) {
        const first = firstOf.get(key);
        if (first !== undefined) {
          // Both hold a set of this name. One the base had, both found as it: already joined.
          if (!key.startsWith("set:")) continue;
          const name = key.slice("set:".length);
          const was = baseSet(name);
          const [one, two] = [first.side.node(first.child), side.node(child)];
          if (
            was !== null &&
            first.side.from.get(first.child) === was &&
            side.from.get(child) === was
          )
            continue;
          const [firstText, text, before] = [
            plain(first.side.text, one),
            plain(side.text, two),
            was === null ? null : plain(baseText, B(was)),
          ];
          if (text === firstText || text === before) continue;
          // Only this side changed it: its words stand. Both, each their own way: the second
          // text's stand, and the clash is told once.
          if (firstText !== before) clash(side === T ? two : one, "words");
          if (firstText === before || side === T)
            texts.set(key, gaps.before.get(child)! + cut(side.text, two.range));
          continue;
        }
        const text = emit(side, child);
        if (text !== null) {
          texts.set(key, gaps.before.get(child)! + text);
          firstOf.set(key, { side, child });
        }
      }
    const keys = lead.map(({ key }) => key).filter((key) => texts.has(key));
    /**
     * What the leading side added or made other, by its text: the other adding the very same thing
     * is it, once. One side's removal and addition side by side can read as one element changed.
     */
    const isNew = (key: string) => /^[ot]:/u.test(key);
    const madeHere = (key: string) => {
      const was = base.tree.nodes.get(key);
      return (
        isNew(key) || (was !== undefined && texts.get(key)!.trim() !== cut(baseText, was.range))
      );
    };
    const added = keys.filter(madeHere).map((key) => texts.get(key)!.trim());
    let after = -1;
    for (const { key } of rest) {
      const at = keys.indexOf(key);
      if (at !== -1) {
        after = at;
        continue;
      }
      const text = texts.get(key);
      if (text === undefined) continue;
      const twin = isNew(key) ? added.indexOf(text.trim()) : -1;
      if (twin !== -1) {
        added.splice(twin, 1);
        continue;
      }
      keys.splice(after + 1, 0, key);
      after++;
    }
    return keys.map((key) => texts.get(key)!).join("") + (leadOurs ? oursGaps : theirsGaps).last;
  };

  const join = (id: NodeId): string => {
    const [o, t] = [O.node(O.of.get(id)!), T.node(T.of.get(id)!)];
    const [was, mine, saved] = [
      cut(baseText, B(id).range),
      cut(oursText, o.range),
      cut(theirsText, t.range),
    ];
    if (mine === saved || (mine === was && !theirsMixed.has(t.id))) return whole(T, t);
    if (saved === was && !oursMixed.has(o.id)) return whole(O, o);
    if (o.tag !== t.tag) {
      if (o.tag !== B(id).tag && t.tag !== B(id).tag) clash(t, "look");
      return o.tag === B(id).tag ? whole(T, t) : whole(O, o);
    }
    wrote(id);
    return (
      joinStartTag(id, o, t) +
      joinContent(id, o, t) +
      (t.endTag === null ? "" : cut(theirsText, t.endTag))
    );
  };

  /** An element as `side` has it, with the other's changes to what the base knows of it; null: gone. */
  const emit = (side: Side, child: NodeId): string | null => {
    const other = side === O ? T : O;
    const node = side.node(child);
    const id = side.from.get(child);
    if (id === undefined) {
      if (!(side === O ? oursMixed : theirsMixed).has(child)) return whole(side, node);
      const gaps = gapsOf(side, node);
      const held = node.children.map((one) => {
        const text = emit(side, one);
        return text === null ? "" : gaps.before.get(one)! + text;
      });
      return (
        cut(side.text, node.startTag) +
        held.join("") +
        gaps.last +
        (node.endTag === null ? "" : cut(side.text, node.endTag))
      );
    }
    // Where both moved it, it stands where the second text has it, once.
    if (side === O && movedBy(T, id)) {
      if (movedBy(O, id) && parentIn(O, id) !== parentIn(T, id))
        clash(T.node(T.of.get(id)!), "place");
      return null;
    }
    if (side === T && movedBy(O, id) && !movedBy(T, id)) return null;
    if (other.of.has(id)) return join(id);
    // The other side took it away.
    if (plain(side.text, node) === plain(baseText, B(id))) return null;
    if (other === T && removals === "stand") return null;
    if (other === O) clashes.push({ label: node.label, tag: node.tag, of: "words", removal: true });
    return whole(side, node);
  };

  /** What stands around the page's body: its title, its size, its own styles. */
  const joinAround = (range: (node: ScreenNode, text: string) => TextRange): string => {
    const [was, mine, saved] = [
      cut(baseText, range(B(base.tree.body), baseText)),
      cut(oursText, range(O.node(O.source.tree.body), oursText)),
      cut(theirsText, range(T.node(T.source.tree.body), theirsText)),
    ];
    if (mine === saved || mine === was) return saved;
    if (saved === was) return mine;
    const lines = [was, mine, saved].map((text) => text.split("\n"));
    if (lines.every((one) => one.length === lines[0]!.length)) {
      const joined = lines[0]!.map((line, at) => {
        const [a, b] = [lines[1]![at]!, lines[2]![at]!];
        return a === b || a === line ? b : b === line ? a : joinText(line, a, b);
      });
      if (joined.every((line) => line !== null)) return joined.join("\n");
    }
    const joined = joinText(was, mine, saved);
    if (joined === null) clash(T.node(T.source.tree.body), "settings");
    return joined ?? saved;
  };

  const text =
    joinAround((node) => [0, node.range[0]]) +
    join(base.tree.body) +
    joinAround((node, side) => [node.range[1], side.length]);
  return doubled ? null : { text, clashes };
}
