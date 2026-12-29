/**
 * A look put on part of a text's words (bold, a colour, a size), written as a person who writes
 * HTML writes it: `<strong>`, `<em>`, `<u>`, or a `<span>` with the look's class. The markup stays
 * as clean as it was: nothing empty, no span in a span, neighbours of one look are one element,
 * and a word that already looks so carries nothing.
 *
 * A new element holds what lies wholly in the range (an element too, which goes into it) and
 * stands inside what reaches past it. An element that holds only words is split where the look
 * leaves part of it; one that holds another element is never split or taken away.
 */
import type { NodeId, ScreenTree, WordRun } from "./model.ts";
import {
  designLengths,
  probesFor,
  tailwindClasses,
  utilitiesFor,
  valueOfUtility,
} from "./utilities.ts";

/** What a look on part of the words says, as a CSS property. */
export type MarkedProperty =
  | "font-weight"
  | "font-style"
  | "text-decoration-line"
  | "color"
  | "font-size"
  /** Where the words lead: a link's address (`href`). */
  | "link";

/**
 * A press on part of the words: a key's look, put on where a word in the range lacks it and taken
 * off where all have it; or a value of the panel (null: the text's own again).
 */
export type WordMark =
  | { readonly toggle: "bold" | "italic" | "underline" }
  | {
      readonly property: "color" | "font-weight" | "font-size" | "link";
      readonly value: string | null;
    };

/** The words as the press leaves them: the new elements they name, each by its start tag. */
export interface MarkedWords {
  readonly runs: ReadonlyArray<WordRun>;
  readonly made: Readonly<Record<NodeId, string>>;
}

/** What a tag says of a look itself, where its classes say nothing of it. */
const TAG_LOOKS: Readonly<Record<string, Partial<Record<MarkedProperty, string>>>> = {
  strong: { "font-weight": "700" },
  b: { "font-weight": "700" },
  em: { "font-style": "italic" },
  i: { "font-style": "italic" },
  u: { "text-decoration-line": "underline" },
  s: { "text-decoration-line": "line-through" },
};
/** A link's own attributes: its element without them is no link. */
const LINK_ATTRIBUTES = new Set(["href", "target", "rel", "download"]);
/** Elements that are a look and nothing else: with none left, they are not written. */
const LOOK_TAGS = new Set(["strong", "b", "em", "i", "u", "s", "span"]);
/** What a look on a line's words is written as: a look's element, or a link. */
export const WORD_LOOKS: ReadonlySet<string> = new Set([...LOOK_TAGS, "a"]);

const TOGGLES = {
  bold: { property: "font-weight", tag: "strong", on: "700", off: "400" },
  italic: { property: "font-style", tag: "em", on: "italic", off: "normal" },
  underline: { property: "text-decoration-line", tag: "u", on: "underline", off: "none" },
} as const;

/** An element among the words: one that stands (`id`), or one the press writes. */
interface Ref {
  readonly key: string;
  readonly id: NodeId | null;
  readonly tag: string;
  readonly attrs: ReadonlyArray<readonly [string, string]>;
  /** It holds another element: never split or taken away. */
  readonly locked: boolean;
}
type Leaf =
  | { readonly kind: "words"; readonly words: string; readonly path: ReadonlyArray<Ref> }
  | { readonly kind: "break"; readonly path: ReadonlyArray<Ref> }
  | { readonly kind: "thing"; readonly run: WordRun; readonly path: ReadonlyArray<Ref> };
interface Built {
  readonly ref: Ref;
  readonly kids: ReadonlyArray<Built | Leaf>;
  /** Written or changed by this press: only these meet their neighbours of one look. */
  readonly touched: boolean;
}

const classesOf = (ref: Ref) =>
  (ref.attrs.find(([name]) => name === "class")?.[1] ?? "").split(/\s+/u).filter(Boolean);
const withClasses = (ref: Ref, classes: ReadonlyArray<string>): Ref["attrs"] => {
  const rest = ref.attrs.filter(([name]) => name !== "class");
  return classes.length === 0 ? rest : [["class", classes.join(" ")], ...rest];
};
const isPlainSpan = (ref: Ref) =>
  ref.tag === "span" && !ref.locked && ref.attrs.every(([name]) => name === "class");
const escapeAttr = (value: string) => value.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;");
const startTagOf = (ref: Ref) =>
  `<${ref.tag}${ref.attrs.map(([name, value]) => ` ${name}="${escapeAttr(value)}"`).join("")}>`;
/** Tags that are one look under two names: `<b>` is a `<strong>`, `<i>` an `<em>`. */
const SAME_LOOK: Readonly<Record<string, string>> = { b: "strong", i: "em" };
const lookKey = (ref: Ref) =>
  [
    SAME_LOOK[ref.tag] ?? ref.tag,
    ...ref.attrs
      .map(([name, value]) =>
        name === "class"
          ? `class=${value.split(/\s+/u).filter(Boolean).toSorted().join(" ")}`
          : `${name}=${value}`,
      )
      .toSorted(),
  ].join("|");

/** The words as leaves, each with the elements it stands in (outermost first), and where each element's words start and end. */
function leavesOf(tree: ScreenTree, runs: ReadonlyArray<WordRun>) {
  const leaves: Array<Leaf> = [];
  const spans = new Map<string, { start: number; end: number }>();
  let at = 0;
  const walk = (list: ReadonlyArray<WordRun>, path: ReadonlyArray<Ref>) => {
    for (const run of list) {
      if (typeof run === "string") {
        leaves.push({ kind: "words", words: run, path });
        at += run.length;
      } else if ("break" in run) {
        leaves.push({ kind: "break", path });
        at += 1;
      } else if (run.kept === true || run.runs.length === 0)
        // A thing among the words, or an element holding nothing (an icon drawn by its class).
        leaves.push({ kind: "thing", run, path });
      else {
        const one = tree.nodes.get(run.node);
        const ref: Ref = {
          key: run.node,
          id: run.node,
          tag: one?.tag ?? "span",
          attrs: [...(one?.attributes ?? new Map<string, string>())],
          locked: run.runs.some((inner) => typeof inner === "object" && "node" in inner),
        };
        const start = at;
        walk(run.runs, [...path, ref]);
        spans.set(ref.key, { start, end: at });
      }
    }
  };
  walk(runs, []);
  return { leaves, spans, total: at };
}

/** The leaves split at a range's two ends, each said inside it or not. */
function cutAt(leaves: ReadonlyArray<Leaf>, from: number, to: number) {
  const cut: Array<{ leaf: Leaf; inside: boolean }> = [];
  let at = 0;
  for (const leaf of leaves) {
    if (leaf.kind === "words") {
      const end = at + leaf.words.length;
      const ends = [from, to].filter((one) => one > at && one < end).map((one) => one - at);
      let start = 0;
      for (const one of [...ends, leaf.words.length]) {
        const words = leaf.words.slice(start, one);
        if (words !== "")
          cut.push({ leaf: { ...leaf, words }, inside: at + start >= from && at + one <= to });
        start = one;
      }
      at = end;
    } else {
      const end = at + (leaf.kind === "break" ? 1 : 0);
      cut.push({
        leaf,
        inside: leaf.kind === "break" ? at >= from && end <= to : at > from && at < to,
      });
      at = end;
    }
  }
  return cut;
}

/** How a design's classes say a look: a value's classes, an element's word of it, and back. */
function lookReader(theme: string | null) {
  const lengths = designLengths(theme);
  const tailwind = tailwindClasses(theme);
  // A link is said by its element's address, never by a class.
  const tokens = (property: MarkedProperty, value: string) =>
    property === "link" ? value : utilitiesFor(property, value, lengths).join(" ");
  const sets = (token: string, property: MarkedProperty) =>
    property !== "link" &&
    !token.includes(":") &&
    probesFor(property).some(
      (probe) => tailwind.isReplacedBy(token, probe) || tailwind.isReplacedBy(probe, token),
    );
  const saysOf = (ref: Ref, property: MarkedProperty): string | null => {
    if (property === "link")
      return ref.tag === "a" ? (ref.attrs.find(([name]) => name === "href")?.[1] ?? null) : null;
    const own = classesOf(ref).filter((token) => sets(token, property));
    if (own.length > 0) return own.join(" ");
    const value = TAG_LOOKS[ref.tag]?.[property];
    return value === undefined ? null : tokens(property, value);
  };
  /** The value a class says, as the panel writes it (`text-primary`: `var(--color-primary)`). */
  const valueOf = (property: MarkedProperty, token: string): string => {
    if (property === "link") return token;
    const name = token.slice(token.indexOf("-") + 1);
    const candidates = [
      valueOfUtility(property, token, lengths),
      ...(property === "font-weight"
        ? ["100", "200", "300", "400", "500", "600", "700", "800", "900"]
        : []),
      ...(property === "font-style" ? ["italic", "normal"] : []),
      ...(property === "text-decoration-line" ? ["underline", "line-through", "none"] : []),
      `var(--color-${name})`,
      `var(--text-${name})`,
      `var(--font-weight-${name})`,
    ];
    return candidates.find((one) => one !== null && tokens(property, one) === token) ?? token;
  };
  return { tokens, sets, saysOf, valueOf };
}

/** The properties a look on part of the words says, as the panel reads them. */
export const MARKED_PROPERTIES: ReadonlyArray<MarkedProperty> = [
  "font-weight",
  "font-style",
  "text-decoration-line",
  "color",
  "font-size",
  "link",
];

/** What an element of the page says itself of each look (`MARKED_PROPERTIES`), as the panel reads it. */
export function ownLookOf(
  tree: ScreenTree,
  node: NodeId,
  theme: string | null,
): Partial<Record<MarkedProperty, string>> {
  const looks = lookReader(theme);
  const one = tree.nodes.get(node);
  const ref: Ref = {
    key: node,
    id: node,
    tag: one?.tag ?? "span",
    attrs: [...(one?.attributes ?? new Map<string, string>())],
    locked: false,
  };
  const out: Partial<Record<MarkedProperty, string>> = {};
  for (const property of MARKED_PROPERTIES) {
    const token = looks.saysOf(ref, property);
    if (token !== null) out[property] = looks.valueOf(property, token);
  }
  return out;
}

/**
 * The looks of the words from `from` to `to`, one per look they differ by: what their own elements
 * say of each property (`MARKED_PROPERTIES`), a property they leave to the text left out. One look
 * where they all look the same; none where the range holds no words.
 */
export function looksIn(input: {
  readonly tree: ScreenTree;
  readonly runs: ReadonlyArray<WordRun>;
  readonly from: number;
  readonly to: number;
  readonly theme: string | null;
}): ReadonlyArray<Partial<Record<MarkedProperty, string>>> {
  const looks = lookReader(input.theme);
  const { leaves } = leavesOf(input.tree, input.runs);
  const words = cutAt(leaves, input.from, input.to).flatMap(({ leaf, inside }) =>
    inside && leaf.kind === "words" ? [leaf] : [],
  );
  const said = words.some((leaf) => leaf.words.trim() !== "");
  const out = new Map<string, Partial<Record<MarkedProperty, string>>>();
  for (const leaf of words) {
    if (said && leaf.words.trim() === "") continue;
    const look: Partial<Record<MarkedProperty, string>> = {};
    for (const property of MARKED_PROPERTIES)
      for (const ref of leaf.path.toReversed()) {
        const token = looks.saysOf(ref, property);
        if (token === null) continue;
        look[property] = looks.valueOf(property, token);
        break;
      }
    out.set(JSON.stringify(look), look);
  }
  return [...out.values()];
}

/**
 * The words of `node` (`runs`, as `runsOf` reads them) with `mark` put on its words from `from`
 * to `to` (a line break counts one, a thing among them none). Null where the range is empty or
 * holds all of its words: the look is then the whole text's, as a press on the text itself.
 */
export function markWords(input: {
  readonly tree: ScreenTree;
  readonly runs: ReadonlyArray<WordRun>;
  readonly from: number;
  readonly to: number;
  readonly mark: WordMark;
  /** The text's own values (what the panel reads on it), where its words say nothing else. */
  readonly base: Readonly<Partial<Record<MarkedProperty, string>>>;
  readonly theme: string | null;
}): MarkedWords | null {
  const { tree, mark, base } = input;
  const looks = lookReader(input.theme);
  const tokens = looks.tokens;
  const toggle = "toggle" in mark ? TOGGLES[mark.toggle] : null;
  const property: MarkedProperty =
    toggle?.property ?? ("property" in mark ? mark.property : "color");
  const sets = (token: string) => looks.sets(token, property);
  /** What an element says of the property, as the classes that say it; null: nothing. */
  const saysOf = (ref: Ref): string | null => looks.saysOf(ref, property);
  const baseValue = base[property];
  const baseOf = baseValue === undefined ? null : tokens(property, baseValue);
  const valueAt = (path: ReadonlyArray<Ref>) => {
    for (const ref of path.toReversed()) {
      const said = saysOf(ref);
      if (said !== null) return said;
    }
    return baseOf;
  };
  const weightOf = (said: string | null) => {
    for (const weight of [100, 200, 300, 400, 500, 600, 700, 800, 900])
      if (said === tokens("font-weight", String(weight))) return weight;
    return Number.parseFloat(base["font-weight"] ?? "400");
  };
  /** Whether a value has the toggled look: bold from semibold up. */
  const has = (said: string | null) =>
    toggle?.property === "font-weight"
      ? weightOf(said) >= 600
      : toggle !== null && said === tokens(property, toggle.on);

  const { leaves, spans, total } = leavesOf(tree, input.runs);
  const [from, to] = [Math.max(0, input.from), Math.min(total, input.to)];
  const isLink = property === "link";
  if (from >= to || (from === 0 && to === total && !isLink)) return null;
  const within = (ref: Ref) => {
    const span = spans.get(ref.key);
    return span === undefined || (span.start >= from && span.end <= to);
  };

  const cut = cutAt(leaves, from, to);

  // On where a word in the range lacks it, else off; a panel's value is set.
  // Blanks count only where the range holds nothing else (the space between two bold words).
  const words = cut.filter(({ leaf, inside }) => inside && leaf.kind === "words");
  const said = words.some(({ leaf }) => leaf.kind === "words" && leaf.words.trim() !== "");
  const turningOn =
    toggle !== null &&
    words.some(
      ({ leaf }) =>
        leaf.kind === "words" && (!said || leaf.words.trim() !== "") && !has(valueAt(leaf.path)),
    );
  const wanted: string | null =
    toggle === null
      ? "value" in mark && mark.value !== null
        ? tokens(property, mark.value)
        : baseOf
      : turningOn
        ? tokens(property, toggle.on)
        : has(baseOf)
          ? tokens(property, toggle.off)
          : baseOf;
  const satisfied = (said: string | null) =>
    toggle === null ? said === wanted : has(said) === turningOn;
  // A new link shows as one: underlined, taken off by ⌘U as any underline.
  const written: Ref =
    isLink && wanted !== null
      ? {
          key: "+link",
          id: null,
          tag: "a",
          attrs: [
            ["href", wanted],
            ["class", tokens("text-decoration-line", "underline")],
          ],
          locked: false,
        }
      : toggle !== null && turningOn
        ? { key: `+${property}`, id: null, tag: toggle.tag, attrs: [], locked: false }
        : {
            key: `+${property}`,
            id: null,
            tag: "span",
            attrs: wanted === null ? [] : [["class", wanted]],
            locked: false,
          };
  const writtenLook = lookKey(written);

  const pathFor = (path: ReadonlyArray<Ref>): ReadonlyArray<Ref> => {
    // What says the property otherwise goes, but where it holds another element: an element of
    // that look alone, or its class. One that says it as the press would write it stays.
    const out: Array<Ref> = [];
    for (const ref of path) {
      // One holding other elements goes only whole: what it holds stands where it stood.
      if (
        saysOf(ref) === null ||
        (ref.locked && !(isLink && within(ref))) ||
        lookKey(ref) === writtenLook
      ) {
        out.push(ref);
        continue;
      }
      const link = isLink && ref.tag === "a";
      const tag = TAG_LOOKS[ref.tag]?.[property] !== undefined || link ? "span" : ref.tag;
      const rest = {
        ...ref,
        tag,
        attrs: withClasses(
          { ...ref, attrs: ref.attrs.filter(([name]) => !link || !LINK_ATTRIBUTES.has(name)) },
          classesOf(ref).filter(
            (one) => !sets(one) && !(link && one === tokens("text-decoration-line", "underline")),
          ),
        ),
      };
      if (LOOK_TAGS.has(tag) && rest.attrs.length === 0) continue;
      out.push({ ...rest, key: `${ref.key}-`, id: null });
    }
    // Never a link in a link: words in one that stays keep it.
    if (
      satisfied(valueAt(out)) ||
      wanted === null ||
      (isLink && out.some((ref) => ref.tag === "a"))
    )
      return out;
    // It stands inside what reaches past the range, around the rest.
    const place = out.findIndex((ref) => ref.id === null || within(ref));
    const at = place < 0 ? out.length : place;
    const above = out[at - 1];
    if (written.tag === "span" && above !== undefined && isPlainSpan(above)) {
      // A span's look goes onto the span it would stand in: that span, split here.
      out[at - 1] = {
        ...above,
        key: `${above.key}+`,
        id: null,
        attrs: withClasses(above, [...classesOf(above), ...wanted.split(" ")]),
      };
      return out;
    }
    return [...out.slice(0, at), written, ...out.slice(at)];
  };
  const marked = cut.map(({ leaf, inside }) =>
    inside ? { ...leaf, path: pathFor(leaf.path) } : leaf,
  );

  // The leaves laid back into elements: neighbours in the same element are in one.
  const build = (list: ReadonlyArray<Leaf>, depth: number): Array<Built | Leaf> => {
    const out: Array<Built | Leaf> = [];
    let group: Array<Leaf> = [];
    const flush = () => {
      if (group.length === 0) return;
      const ref = group[0]!.path[depth]!;
      out.push(oneSpan({ ref, kids: build(group, depth + 1), touched: ref.id === null }));
      group = [];
    };
    for (const leaf of list) {
      const ref = leaf.path[depth];
      if (ref === undefined) {
        flush();
        out.push(leaf);
      } else {
        if (group.length > 0 && group[0]!.path[depth]!.key !== ref.key) flush();
        group.push(leaf);
      }
    }
    flush();
    return meet(out);
  };
  /** A new span that holds only a span is one span with both looks. */
  const oneSpan = (one: Built): Built => {
    const [only] = one.kids;
    if (
      one.kids.length !== 1 ||
      only === undefined ||
      !("ref" in only) ||
      !one.touched ||
      !isPlainSpan(one.ref) ||
      !isPlainSpan(only.ref)
    )
      return one;
    return {
      ref: {
        ...only.ref,
        key: `${only.ref.key}+`,
        id: null,
        attrs: withClasses(only.ref, [...classesOf(only.ref), ...classesOf(one.ref)]),
      },
      kids: only.kids,
      touched: true,
    };
  };
  /** Neighbours of one look, one of them written by the press, are one element. */
  const meet = (list: ReadonlyArray<Built | Leaf>): Array<Built | Leaf> => {
    const out: Array<Built | Leaf> = [];
    for (const one of list) {
      const last = out.at(-1);
      if (
        last !== undefined &&
        "ref" in last &&
        "ref" in one &&
        (last.touched || one.touched) &&
        !(last.ref.locked && one.ref.locked) &&
        lookKey(last.ref) === lookKey(one.ref)
      ) {
        // The one that stands keeps its name: the one holding elements, else the first.
        const keep =
          one.ref.locked || (last.ref.id === null && one.ref.id !== null) ? one.ref : last.ref;
        out[out.length - 1] = { ref: keep, kids: meet([...last.kids, ...one.kids]), touched: true };
      } else out.push(one);
    }
    return out;
  };
  const laid = build(marked, 0);

  // Into runs: an element that stands keeps its id once; the rest are written new.
  const made: Record<NodeId, string> = {};
  const used = new Set<NodeId>();
  const runsOfBuilt = (list: ReadonlyArray<Built | Leaf>): Array<WordRun> => {
    const out: Array<WordRun> = [];
    for (const one of list) {
      if ("ref" in one) {
        let id = one.ref.id;
        if (id === null || used.has(id)) {
          id = `+${String(Object.keys(made).length)}`;
          made[id] = startTagOf(one.ref);
        } else used.add(id);
        out.push({ node: id, runs: runsOfBuilt(one.kids) });
      } else if (one.kind === "words") {
        const last = out.at(-1);
        if (typeof last === "string") out[out.length - 1] = last + one.words;
        else out.push(one.words);
      } else out.push(one.kind === "break" ? { break: true } : one.run);
    }
    return out;
  };
  return { runs: runsOfBuilt(laid), made };
}

/**
 * The words of the link a place among the words stands in (letters `at`, as `markWords` counts
 * them): where they start and end, and its address; null where it stands in none.
 */
export function linkAround(
  tree: ScreenTree,
  runs: ReadonlyArray<WordRun>,
  at: number,
): { readonly from: number; readonly to: number; readonly href: string } | null {
  const { leaves, spans } = leavesOf(tree, runs);
  let start = 0;
  for (const leaf of leaves) {
    const length = leaf.kind === "words" ? leaf.words.length : leaf.kind === "break" ? 1 : 0;
    if (at >= start && at <= start + length)
      for (const ref of leaf.path.toReversed()) {
        const href = ref.tag === "a" ? ref.attrs.find(([name]) => name === "href")?.[1] : undefined;
        const span = spans.get(ref.key);
        if (href !== undefined && span !== undefined)
          return { from: span.start, to: span.end, href };
      }
    start += length;
  }
  return null;
}
