/**
 * A person's edit of a page as the ops that say it (SAVES-OPS.md §2), made at the moment of the
 * edit from the page as it stands and its elements' ids: what the canvas names by node becomes
 * what every Mate names by id. Duplicate is inserts, wrap an insert and moves, unwrap moves and a
 * delete; a thing put or moved into a line of words, or out of one, says where among the words. Pure: the values an element had are read by the caller's `valueOf` (the inspector's
 * reading), the rest from the page's own text.
 */
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

import { applyEdit, looseRuns } from "./edit.ts";
import type { NodeId, ScreenEdit, ScreenNode, ScreenTree, WordRun } from "./model.ts";
import type { DesignAmong } from "@t3tools/contracts";

import { applyOps, type Id, type IdText, type Op, type Place } from "./ops.ts";
import { INLINE_ELEMENTS, elementOrder, readScreen, type ScreenSource } from "./tree.ts";

/** The step an edit is made in: its seat and counter name what it puts in (`s:<seat>:<clock>:<n>`). */
export interface EditStep {
  readonly seat: string;
  readonly clock: number;
}

/** An element's start tag in a text, from where it begins, its quoted values read past. */
const startTagFrom = (text: string, from: number): string => {
  let quote: string | null = null;
  for (let at = from + 1; at < text.length; at++) {
    const char = text[at];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return text.slice(from, at + 1);
  }
  return text.slice(from);
};

/** An attribute's value in a start tag; null where it has none. */
const attributeIn = (tag: string, name: string): string | null => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "iu").exec(
    tag,
  );
  return found === null ? null : (found[1] ?? found[2] ?? found[3] ?? "");
};

/** How a start tag writes a look: its class tokens, and its inline declarations by name. */
const lookIn = (tag: string) => ({
  classes: (attributeIn(tag, "class") ?? "").split(/\s+/u).filter(Boolean),
  style: new Map(
    (attributeIn(tag, "style") ?? "").split(";").flatMap((declaration) => {
      const colon = declaration.indexOf(":");
      const name = colon < 0 ? "" : declaration.slice(0, colon).trim().toLowerCase();
      return name === "" ? [] : [[name, declaration.slice(colon + 1).trim()] as const];
    }),
  ),
});

/**
 * What an edit wrote on an element and took away from it, its start tag before and after: class
 * tokens, and `style:<name>` for an inline declaration; one changed in place is in both.
 */
const writtenLook = (
  before: string,
  after: string,
): { readonly add: ReadonlyArray<string>; readonly drop: ReadonlyArray<string> } => {
  const was = lookIn(before);
  const now = lookIn(after);
  return {
    add: [
      ...now.classes.filter((token) => !was.classes.includes(token)),
      ...[...now.style]
        .filter(([name, value]) => was.style.get(name) !== value)
        .map(([name]) => `style:${name}`),
    ],
    // A declaration that stood and was changed is in both: what stood before is taken away (its
    // value is the op's `from`), so an undo puts it back, never takes it away.
    drop: [
      ...was.classes.filter((token) => !now.classes.includes(token)),
      ...[...was.style]
        .filter(([name, value]) => now.style.get(name) !== value)
        .map(([name]) => `style:${name}`),
    ],
  };
};

/**
 * The things a piece of html puts in, each one element, with how many elements it holds below
 * itself, in document order. Words among them outside any element are a `<span>` each, as an
 * ungroup makes them (`looseRuns`): no op could carry them bare.
 */
const rootsOf = (
  html: string,
): ReadonlyArray<{ readonly html: string; readonly inside: number }> => {
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  const below = (node: DefaultTreeAdapterTypes.ChildNode): number =>
    "childNodes" in node
      ? node.childNodes.reduce(
          (sum, child) => sum + ("tagName" in child ? 1 + below(child) : below(child)),
          0,
        )
      : 0;
  const roots: Array<{ html: string; inside: number }> = [];
  for (const node of fragment.childNodes) {
    if ("tagName" in node) {
      const at = node.sourceCodeLocation;
      roots.push({
        html: at ? html.slice(at.startOffset, at.endOffset) : html,
        inside: below(node),
      });
    } else if (node.nodeName === "#text") {
      const text = node as DefaultTreeAdapterTypes.TextNode;
      if (text.value.trim() === "") continue;
      // The words as the html spells them (its entities kept), their blanks around left out.
      const at = text.sourceCodeLocation;
      const spelled = at ? html.slice(at.startOffset, at.endOffset) : text.value;
      roots.push({ html: `<span>${spelled.trim()}</span>`, inside: 0 });
    }
  }
  return roots.length === 0 ? [{ html, inside: 0 }] : roots;
};

/** How many elements a piece holds, itself among them. */
const sizeOf = (tree: ScreenTree, node: NodeId): number =>
  1 + (tree.nodes.get(node)?.children ?? []).reduce((sum, child) => sum + sizeOf(tree, child), 0);

/**
 * A page whose ids do not line up with its elements, by number or by place: ids are named by
 * place, so an op made from it would name a neighbour. No op is made from it.
 */
export interface IdsApart {
  readonly apart: "ids";
  readonly elements: number;
  readonly ids: number;
}

export function editOps(
  page: IdText,
  edit: ScreenEdit,
  step: EditStep,
  valueOf: (node: NodeId, prop: string) => string | null,
  /** The page's tree where the caller has read it already: a page is read once. */
  read: ScreenTree = readScreen(page.text),
  /** The design's theme: a look's tokens are written by it, as the edit wrote them. */
  theme: string | null = null,
  /** The page as read for edits (`readScreenSource`), where the caller holds it. */
  reading?: ScreenSource,
): ReadonlyArray<Op> | IdsApart {
  const tree = read;
  const order = elementOrder(tree);
  if (page.ids.size !== order.length || order.some((_, at) => !page.ids.has(at)))
    return { apart: "ids", elements: order.length, ids: page.ids.size };
  const idOf = (node: NodeId): Id => {
    if (node === tree.body) return "body";
    const id = page.ids.get(order.indexOf(node));
    if (id === undefined) throw new Error(`no id for ${node}`);
    return id;
  };
  let made = 0;
  const fresh = (): Id => `s:${step.seat}:${String(step.clock)}:${String(made++)}`;
  const children = (parent: NodeId) => tree.nodes.get(parent)?.children ?? [];
  /** Where a child stands: after its sibling before it, and where among its parent's words. */
  const placeOf = (node: NodeId): Place => {
    const parent = tree.nodes.get(node)?.parent ?? tree.body;
    const siblings = children(parent);
    const at = siblings.indexOf(node);
    const among = amongOf(page.text, tree, node);
    return {
      parent: idOf(parent),
      after: at <= 0 ? null : idOf(siblings[at - 1]!),
      ...(among === undefined ? {} : { among }),
    };
  };
  /** The place at a gap among a parent's children, the moved ones not counted. */
  const gapOf = (parent: NodeId, index: number, leaving: ReadonlySet<NodeId>): Place => {
    const before = children(parent)
      .slice(0, index)
      .filter((child) => !leaving.has(child));
    const last = before.at(-1);
    return { parent: idOf(parent), after: last === undefined ? null : idOf(last) };
  };
  const source = (node: NodeId) => {
    const [from, to] = tree.nodes.get(node)!.range;
    return page.text.slice(from, to);
  };
  const deleteOf = (node: NodeId): Op => {
    const at = order.indexOf(node);
    return {
      op: "delete",
      id: idOf(node),
      was: source(node),
      ids: order.slice(at, at + sizeOf(tree, node)).map(idOf),
      ...placeOf(node),
    };
  };
  /** Moves of nodes into one gap, in their order, each after the one before it. */
  const movesInto = (nodes: ReadonlyArray<NodeId>, start: Place): ReadonlyArray<Op> => {
    let after = start.after;
    return nodes.map((node) => {
      const op: Op = {
        op: "move",
        id: idOf(node),
        from: placeOf(node),
        parent: start.parent,
        after,
      };
      after = idOf(node);
      return op;
    });
  };
  const ops = ((): ReadonlyArray<Op> => {
    switch (edit.kind) {
      case "style":
        // Each property's tokens as the edit writes them on that element alone, off its own page:
        // what every fold writes, never a value worked out again (SAVES-OPS.md §2).
        return edit.nodes.flatMap((node) => {
          const at = tree.nodes.get(node)?.range[0];
          return Object.entries(edit.set).map(([prop, to]) => {
            const one =
              at === undefined
                ? null
                : applyEdit(
                    page.text,
                    {
                      kind: "style",
                      nodes: [node],
                      set: { [prop]: to },
                      ...(edit.when === undefined ? {} : { when: edit.when }),
                    },
                    theme,
                    ...(reading === undefined ? [] : [reading]),
                  );
            return {
              op: "style" as const,
              id: idOf(node),
              prop,
              to,
              // What stood: as the inspector read it, else as the element declares it inline (its
              // value is what an undo writes back for a `style:` token), never nothing for a value
              // that stood before a look was measured.
              from:
                valueOf(node, prop) ??
                (at === undefined
                  ? null
                  : (lookIn(startTagFrom(page.text, at)).style.get(prop) ?? null)),
              ...(edit.when === undefined ? {} : { when: edit.when }),
              ...(at === undefined || one === null
                ? { add: [], drop: [] }
                : writtenLook(startTagFrom(page.text, at), startTagFrom(one.text, at))),
            };
          });
        });
      case "attribute":
        return edit.nodes.flatMap((node): ReadonlyArray<Op> => {
          const from = tree.nodes.get(node)?.attributes.get(edit.name) ?? null;
          if (edit.name !== "class")
            return [{ op: "attr", id: idOf(node), name: edit.name, to: edit.value, from }];
          // One op per class, never the whole attribute.
          const was = new Set((from ?? "").split(/\s+/u).filter(Boolean));
          const now = new Set((edit.value ?? "").split(/\s+/u).filter(Boolean));
          return [
            ...[...was]
              .filter((name) => !now.has(name))
              .map((name) => ({
                op: "class" as const,
                id: idOf(node),
                name,
                to: false,
                from: true,
              })),
            ...[...now]
              .filter((name) => !was.has(name))
              .map((name) => ({
                op: "class" as const,
                id: idOf(node),
                name,
                to: true,
                from: false,
              })),
          ];
        });
      case "text": {
        const node = tree.nodes.get(edit.node);
        // Words set whole on a line that holds things: its words around the things kept whole,
        // as they stood and as the edit wrote them (a `text` op could not say where they stand).
        if (node !== undefined && node.children.length > 0) {
          const written = applyEdit(page.text, edit, null);
          if (written === null) return [];
          const after = readScreen(written.text);
          const there = elementOrder(after)[order.indexOf(edit.node)];
          const line = there === undefined ? undefined : after.nodes.get(there);
          if (line === undefined || line.children.length !== node.children.length) return [];
          /** Its words with each thing kept whole, a thing by the id of the one at its place here. */
          const kept = (text: string, read: ScreenTree, at: ScreenNode): ReadonlyArray<WordRun> =>
            runsOf(text, read, at.id).map((run) =>
              typeof run === "string" || "break" in run
                ? run
                : {
                    node: idOf(node.children[at.children.indexOf(run.node)]!),
                    runs: [],
                    kept: true as const,
                  },
            );
          return [
            {
              op: "runs",
              id: idOf(edit.node),
              to: kept(written.text, after, line),
              from: kept(page.text, tree, node),
            },
          ];
        }
        const from = node ? textOf(page.text, tree, edit.node) : "";
        return [{ op: "text", id: idOf(edit.node), to: edit.text, from }];
      }
      case "words": {
        // An inline element among the words by its id, which every Mate knows it by.
        const named = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
          runs.map((run) =>
            typeof run === "string" || "break" in run
              ? run
              : { ...run, node: idOf(run.node), runs: named(run.runs) },
          );
        const from = runsOf(page.text, tree, edit.node);
        // An inline element the typing took out, with all it held, goes by a deletion of its own
        // beside the words: a deletion's rules hold for it (another's change on it is told lost),
        // and taking the typing back brings it back from any saved base.
        const nodesIn = (runs: ReadonlyArray<WordRun>): ReadonlyArray<NodeId> =>
          runs.flatMap((run) =>
            typeof run === "string" || "break" in run ? [] : [run.node, ...nodesIn(run.runs)],
          );
        const kept = new Set(nodesIn(edit.runs));
        const outOf = (runs: ReadonlyArray<WordRun>): ReadonlyArray<NodeId> =>
          runs.flatMap((run) =>
            typeof run === "string" || "break" in run
              ? []
              : kept.has(run.node)
                ? outOf(run.runs)
                : [run.node],
          );
        const pieceOf = (node: NodeId) =>
          order.slice(order.indexOf(node), order.indexOf(node) + sizeOf(tree, node));
        return [
          ...outOf(from)
            .filter((node) => pieceOf(node).every((one) => !kept.has(one)))
            .map(deleteOf),
          { op: "runs", id: idOf(edit.node), to: named(edit.runs), from: named(from) },
        ];
      }
      case "insert": {
        // Several things put in at once (a paste of three, a drop of several, html with several
        // roots) are an insert each, one after the other: an insert is one element, and an undo
        // takes all of them away, never the first alone.
        let after: Place | null = null;
        return rootsOf(edit.html).map(({ html, inside }) => {
          const id = fresh();
          made += inside;
          const place: Place = after ?? gapOf(edit.parent, edit.index, new Set());
          after = { parent: place.parent, after: id };
          return { op: "insert" as const, id, html, ...place };
        });
      }
      case "remove":
        return edit.nodes.map(deleteOf);
      case "move":
        return movesInto(edit.nodes, gapOf(edit.parent, edit.index, new Set(edit.nodes)));
      case "duplicate": {
        // Each copy right after what it copies; its elements take the step's next ids in order.
        return edit.nodes.map((node) => {
          const id = fresh();
          made += sizeOf(tree, node) - 1;
          return {
            op: "insert" as const,
            id,
            html: source(node),
            parent: placeOf(node).parent,
            after: idOf(node),
          };
        });
      }
      case "wrap": {
        // The new container takes the first one's place; the wrapped ones move into it.
        const written = applyEdit(page.text, edit, null);
        const first = edit.nodes[0];
        if (!written || first === undefined) return [];
        const shell = shellOf(written.text, tree, first);
        const id = fresh();
        return [
          { op: "insert", id, html: shell, ...placeOf(first) },
          ...movesInto(edit.nodes, { parent: id, after: null }),
        ];
      }
      case "unwrap": {
        // Its children go where it stood, in their order, its loose words each in a `<span>` of
        // their own put in at their place (`looseRuns`, as the edit writes them); then it goes, empty.
        const into = placeOf(edit.node);
        const runs = looseRuns(page.text, tree.nodes, edit.node);
        const items = [
          ...children(edit.node).map((node) => ({ at: tree.nodes.get(node)!.range[0], node })),
          ...runs.map(([from, to]) => ({ at: from, words: page.text.slice(from, to) })),
        ].toSorted((a, b) => a.at - b.at);
        let after = into.after;
        const out: Array<Op> = [];
        for (const item of items) {
          if ("words" in item) {
            const id = fresh();
            out.push({
              op: "insert",
              id,
              html: `<span>${item.words}</span>`,
              parent: into.parent,
              after,
            });
            after = id;
          } else {
            out.push({
              op: "move",
              id: idOf(item.node),
              from: placeOf(item.node),
              parent: into.parent,
              after,
            });
            after = idOf(item.node);
          }
        }
        return [
          ...out,
          {
            op: "delete",
            id: idOf(edit.node),
            was: withoutChildren(page.text, tree, edit.node),
            ids: [idOf(edit.node)],
            ...into,
          },
        ];
      }
      case "head": {
        const { kind: _, ...to } = edit;
        const from = Object.fromEntries(
          Object.keys(to).map((key) => [key, tree.head[key as keyof typeof to]]),
        );
        return [{ op: "head", to, from }];
      }
    }
  })();
  return withAmong(page, edit, ops.filter(changes));
}

/**
 * Whether an op changes anything. One that sets what stands already is none, and is not made: the
 * fold takes the latest op on a value as its owner, so a look that writes no token would take a
 * standing one away (Ana's boxes lined up where they stood lost their place). A move says a whole
 * place, read after the edit's moves before it, so it is never judged alone: each stays.
 */
const changes = (op: Op): boolean => {
  switch (op.op) {
    case "style":
      return op.add.length + op.drop.length > 0;
    case "class":
    case "attr":
    case "text":
    case "token":
      return op.to !== op.from;
    case "runs":
    case "head":
    case "entry":
      return JSON.stringify(op.to) !== JSON.stringify(op.from);
    default:
      return true;
  }
};

/**
 * Where among a line of words a thing stands in a page (SAVES-OPS §2): its parent's loose words
 * before it, blanks left out, from its sibling before it (the parent's start where none), and
 * whether a blank stands right before and right after it. None where the parent holds no words.
 */
function amongOf(text: string, tree: ScreenTree, node: NodeId): DesignAmong | undefined {
  const one = tree.nodes.get(node);
  const parent =
    one?.parent === undefined || one.parent === null ? undefined : tree.nodes.get(one.parent);
  if (
    one === undefined ||
    parent === undefined ||
    looseRuns(text, tree.nodes, parent.id).length === 0
  )
    return undefined;
  const siblings = parent.children;
  const at = siblings.indexOf(node);
  const prev = at > 0 ? tree.nodes.get(siblings[at - 1]!) : undefined;
  const next = at + 1 < siblings.length ? tree.nodes.get(siblings[at + 1]!) : undefined;
  const before = text.slice(prev?.range[1] ?? parent.startTag[1], one.range[0]);
  const after = text.slice(one.range[1], next?.range[0] ?? parent.endTag?.[0] ?? parent.range[1]);
  return {
    chars: before.replace(/\s/gu, "").length,
    spaceBefore: /\s$/u.test(before),
    spaceAfter: /^\s/u.test(after),
  };
}

/**
 * Each thing an edit puts or moves into a line of words says where among the words it went, as
 * the edit's own page has it: its ops folded give that page's ids in order, so each thing is found
 * there by its id.
 */
function withAmong(page: IdText, edit: ScreenEdit, ops: ReadonlyArray<Op>): ReadonlyArray<Op> {
  if (!ops.some((op) => op.op === "insert" || op.op === "move")) return ops;
  const written = applyEdit(page.text, edit, null);
  if (written === null) return ops;
  const tree = readScreen(written.text);
  const order = elementOrder(tree);
  const folded = applyOps("edit", page.text, page.ids, ops);
  if (folded.ids.size !== order.length) return ops;
  const nodeOf = new Map([...folded.ids].map(([at, id]) => [id, order[at]!] as const));
  return ops.map((op) => {
    if (op.op !== "insert" && op.op !== "move") return op;
    const node = nodeOf.get(op.id);
    const among = node === undefined ? undefined : amongOf(written.text, tree, node);
    return among === undefined ? op : { ...op, among };
  });
}

/** An element's whole plain words, as its text holds them between its tags. */
function textOf(text: string, tree: ScreenTree, node: NodeId): string {
  const found = tree.nodes.get(node);
  if (!found) return "";
  const [from, to] = found.range;
  const piece = text.slice(from, to);
  const open = piece.indexOf(">");
  const close = piece.lastIndexOf("</");
  return open < 0 || close < open ? "" : piece.slice(open + 1, close);
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};
/** Words as a page reads them: its entities as the characters they stand for. */
const decoded = (raw: string) =>
  raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) =>
    name.startsWith("#x") || name.startsWith("#X")
      ? String.fromCodePoint(Number.parseInt(name.slice(2), 16))
      : name.startsWith("#")
        ? String.fromCodePoint(Number(name.slice(1)))
        : (ENTITIES[name.toLowerCase()] ?? whole),
  );

/**
 * An element's words as they stand, in the form a `words` edit writes them: what it held before
 * the edit, so taking the edit back writes them again. Inline elements by their names in this
 * text, a line break as one, anything else among the words kept as written.
 */
function runsOf(text: string, tree: ScreenTree, node: NodeId): ReadonlyArray<WordRun> {
  const found = tree.nodes.get(node);
  if (!found) return [];
  const runs: WordRun[] = [];
  const words = (from: number, to: number) => {
    const plain = decoded(text.slice(from, to)).replace(/\s+/gu, " ");
    if (plain !== "") runs.push(plain);
  };
  let at = found.startTag[1];
  for (const child of found.children) {
    const one = tree.nodes.get(child);
    if (!one) continue;
    words(at, one.range[0]);
    runs.push(
      one.tag === "br"
        ? { break: true }
        : INLINE_ELEMENTS.has(one.tag)
          ? { node: child, runs: runsOf(text, tree, child) }
          : { node: child, runs: [], kept: true },
    );
    at = one.range[1];
  }
  words(at, found.endTag?.[0] ?? found.range[1]);
  // The edges' own white space is the page's layout, not its words.
  const first = runs[0];
  if (typeof first === "string") runs[0] = first.trimStart();
  const last = runs.at(-1);
  if (typeof last === "string") runs[runs.length - 1] = last.trimEnd();
  return runs.filter((run) => run !== "");
}

/** The element as it stands without what it holds: `<div class="…"></div>`. */
function emptied(text: string, tree: ScreenTree, node: NodeId): string {
  const found = tree.nodes.get(node);
  if (!found) return "";
  const [from, to] = found.range;
  const piece = text.slice(from, to);
  const open = piece.indexOf(">");
  const close = piece.lastIndexOf("</");
  return open < 0 || close < open ? piece : piece.slice(0, open + 1) + piece.slice(close);
}

/**
 * The element as it stood once what it held went out: its own words stay, its elements go (an
 * ungroup moves them out first). A deletion's `was` is the piece as it stood (SAVES-OPS §2).
 */
function withoutChildren(text: string, tree: ScreenTree, node: NodeId): string {
  const found = tree.nodes.get(node);
  if (!found) return "";
  const [from, to] = found.range;
  let piece = text.slice(from, to);
  for (const child of [...found.children].toReversed()) {
    const [a, b] = tree.nodes.get(child)!.range;
    piece = piece.slice(0, a - from) + piece.slice(b - from);
  }
  return piece;
}

/** The container a wrap wrote around `first`, empty: found in the written text where `first` stood. */
function shellOf(written: string, tree: ScreenTree, first: NodeId): string {
  const start = tree.nodes.get(first)!.range[0];
  const now = readScreen(written);
  const shell = [...now.nodes.values()].find(
    (node) => node.range[0] === start && node.id !== now.body,
  );
  return shell ? emptied(written, now, shell.id) : "<div></div>";
}
