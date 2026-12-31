/**
 * A person's edit of a page as the ops that say it (SAVES-OPS.md §2), made at the moment of the
 * edit from the page as it stands and its elements' ids: what the canvas names by node becomes
 * what every Mate names by id. Duplicate is inserts, wrap an insert and moves, unwrap moves and a
 * delete; a thing put or moved into a line of words, or out of one, says where among the words. Pure: the values an element had are read by the caller's `valueOf` (the inspector's
 * reading), the rest from the page's own text.
 */
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

import {
  amongWordsOf,
  applyEdit,
  looseRuns,
  runsOf,
  outermostOf,
  tagOfStart,
  textHtml,
} from "./edit.ts";
import type { NodeId, ScreenEdit, ScreenTree, WordRun } from "./model.ts";
import { pageNow, type Id, type IdText, type Op, type Place } from "./ops.ts";
import { elementOrder, readScreen, type ScreenSource } from "./tree.ts";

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
  /** The text this edit makes of the page, and its tree, where the caller made it already. */
  written?: { readonly text: string; readonly tree: ScreenTree },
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
  /** What an edit of several things acts on, as the edit itself takes them (`outermostOf`). */
  const picked = (nodes: ReadonlyArray<NodeId>) => outermostOf(tree, nodes) ?? [];
  /** Where a child stands: after its sibling before it, and where among its parent's words. */
  const placeOf = (node: NodeId): Place => {
    const parent = tree.nodes.get(node)?.parent ?? tree.body;
    const siblings = children(parent);
    const at = siblings.indexOf(node);
    const among = amongWordsOf(page.text, tree, node);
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
  /** A deletion of a node with all it holds; `alone`: of it alone, what it holds left standing. */
  const deleteOf = (node: NodeId, alone = false): Op => {
    const at = order.indexOf(node);
    return {
      op: "delete",
      id: idOf(node),
      was: source(node),
      ids: alone ? [idOf(node)] : order.slice(at, at + sizeOf(tree, node)).map(idOf),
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
        // what every fold writes, never a value worked out again (SAVES-OPS.md §2). Of them only
        // what the whole set changes: a token one property takes away and a later one keeps
        // (`padding` cleared, then `padding-inline` as it was) stays, and one a property writes
        // that a later one takes away never stands. What the whole set changes and no property
        // writes alone goes to the property that last wrote it, the set written up to each.
        return edit.nodes.flatMap((node) => {
          const at = tree.nodes.get(node)?.range[0];
          const entries = Object.entries(edit.set);
          if (at === undefined)
            return entries.map(([prop, to]) => ({
              op: "style" as const,
              id: idOf(node),
              prop,
              to,
              from: valueOf(node, prop),
              ...(edit.when === undefined ? {} : { when: edit.when }),
              add: [],
              drop: [],
            }));
          const original = startTagFrom(page.text, at);
          /** The element's start tag with these properties set, as the edit writes them. */
          const tagWith = (set: Readonly<Record<string, string | null>>) => {
            const one = applyEdit(
              page.text,
              {
                kind: "style",
                nodes: [node],
                set,
                ...(edit.when === undefined ? {} : { when: edit.when }),
              },
              theme,
              ...(reading === undefined ? [] : [reading]),
            );
            return one === null ? null : startTagFrom(one.text, at);
          };
          const whole = writtenLook(original, tagWith(edit.set) ?? original);
          const own = entries.map(([prop, to]) => {
            const tag = tagWith({ [prop]: to });
            const look = tag === null ? { add: [], drop: [] } : writtenLook(original, tag);
            return {
              add: look.add.filter((token) => whole.add.includes(token)),
              drop: look.drop.filter((token) => whole.drop.includes(token)),
            };
          });
          const unsaid = (kind: "add" | "drop") =>
            whole[kind].filter((token) => !own.some((one) => one[kind].includes(token)));
          if (unsaid("add").length + unsaid("drop").length > 0) {
            const tags = [original];
            for (const index of entries.keys())
              tags.push(tagWith(Object.fromEntries(entries.slice(0, index + 1))) ?? tags.at(-1)!);
            const steps = entries.map((_, index) => writtenLook(tags[index]!, tags[index + 1]!));
            for (const kind of ["add", "drop"] as const)
              for (const token of unsaid(kind)) {
                const by = steps.findLastIndex((one) => one[kind].includes(token));
                if (by >= 0) own[by] = { ...own[by]!, [kind]: [...own[by]![kind], token] };
              }
          }
          // A token several properties write is the last one's: its own write stands in place.
          const last = (kind: "add" | "drop", token: string) =>
            own.findLastIndex((one) => one[kind].includes(token));
          return entries.map(([prop, to], index) => ({
            op: "style" as const,
            id: idOf(node),
            prop,
            to,
            // What stood: as the inspector read it, else as the element declares it inline (its
            // value is what an undo writes back for a `style:` token), never nothing for a value
            // that stood before a look was measured.
            from: valueOf(node, prop) ?? lookIn(original).style.get(prop) ?? null,
            ...(edit.when === undefined ? {} : { when: edit.when }),
            add: own[index]!.add.filter((token) => last("add", token) === index),
            drop: own[index]!.drop.filter((token) => last("drop", token) === index),
          }));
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
      case "words": {
        // A new element among the words (a look put on part of them) is put in by an insert of its
        // own, with its words, before the words name it: its id is the step's, as any insert's.
        const made = edit.made ?? {};
        const madeIds = new Map<NodeId, Id>();
        // In document order, as an insert names what its piece holds: a line break in one too.
        const nameMade = (runs: ReadonlyArray<WordRun>, within: boolean) => {
          for (const run of runs) {
            if (typeof run === "string") continue;
            if ("break" in run) {
              if (within) fresh();
              continue;
            }
            const isNew = made[run.node] !== undefined;
            if (isNew) madeIds.set(run.node, fresh());
            nameMade(run.runs, within || isNew);
          }
        };
        nameMade(edit.runs, false);
        // An inline element among the words by its id, which every Mate knows it by.
        const named = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
          runs.map((run) =>
            typeof run === "string" || "break" in run
              ? run
              : { ...run, node: madeIds.get(run.node) ?? idOf(run.node), runs: named(run.runs) },
          );
        /** A new element as it is put in: its words, and the new ones in it; what stands moves in. */
        const htmlOf = (node: NodeId, runs: ReadonlyArray<WordRun>): string => {
          const start = made[node];
          if (start === undefined) return "";
          const inner = runs
            .map((run) =>
              typeof run === "string"
                ? textHtml(run)
                : "break" in run
                  ? "<br>"
                  : htmlOf(run.node, run.runs),
            )
            .join("");
          return `${start}${inner}</${tagOfStart(start)}>`;
        };
        /**
         * Where each new element stands among the words, and each that stands that goes into
         * another (into a new one, or one it meets): by the element before it there and the words
         * between, as any place among words.
         */
        const placed = (
          runs: ReadonlyArray<WordRun>,
          parent: NodeId,
          inNew: boolean,
        ): ReadonlyArray<Op> =>
          runs.flatMap((run, at): ReadonlyArray<Op> => {
            if (typeof run === "string" || "break" in run) return [];
            const id = madeIds.get(run.node);
            const inner = placed(run.runs, run.node, id !== undefined);
            // A new one in a new one is in its html; one that stands where it stood stays.
            const stays = id === undefined ? tree.nodes.get(run.node)?.parent === parent : inNew;
            if (stays) return inner;
            const before = runs.slice(0, at);
            const last = before.findLastIndex((one) => typeof one === "object" && "node" in one);
            const prior = last < 0 ? null : (before[last] as Extract<WordRun, { node: NodeId }>);
            const wordsOf = (list: ReadonlyArray<WordRun>) =>
              list.map((one) => (typeof one === "string" ? one : "")).join("");
            const next = runs.slice(at + 1);
            const end = next.findIndex((one) => typeof one === "object" && "node" in one);
            const [ahead, behind] = [
              wordsOf(before.slice(last + 1)),
              wordsOf(end < 0 ? next : next.slice(0, end)),
            ];
            const place = {
              parent: madeIds.get(parent) ?? idOf(parent),
              after: prior === null ? null : (madeIds.get(prior.node) ?? idOf(prior.node)),
              among: {
                chars: ahead.replace(/\s/gu, "").length,
                spaceBefore: /\s$/u.test(ahead),
                spaceAfter: /^\s/u.test(behind),
              },
            };
            // A new one is put in with its words; what stands in it goes in after it.
            if (id !== undefined)
              return [
                { op: "insert" as const, id, html: htmlOf(run.node, run.runs), ...place },
                ...inner,
              ];
            return [
              { op: "move" as const, id: idOf(run.node), from: placeOf(run.node), ...place },
              ...inner,
            ];
          });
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
          // One whose elements the words keep elsewhere (a link taken off what it held) goes
          // alone, dissolved: what it held stands where the words put it.
          ...outOf(from).map((node) =>
            deleteOf(
              node,
              pieceOf(node).some((one) => kept.has(one)),
            ),
          ),
          ...placed(edit.runs, edit.node, false),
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
        return picked(edit.nodes).map((node) => deleteOf(node));
      case "move":
        return movesInto(
          picked(edit.nodes),
          gapOf(edit.parent, edit.index, new Set(picked(edit.nodes))),
        );
      case "duplicate": {
        // Each copy right after what it copies; its elements take the step's next ids in order.
        return picked(edit.nodes).map((node) => {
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
        const nodes = picked(edit.nodes);
        const first = nodes[0];
        if (!written || first === undefined) return [];
        const shell = shellOf(written.text, tree, first);
        const id = fresh();
        return [
          { op: "insert", id, html: shell, ...placeOf(first) },
          ...movesInto(nodes, { parent: id, after: null }),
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
  return withAmong(page, edit, step, ops.filter(changes), written);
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
 * Each thing an edit puts or moves into a line of words says where among the words it went, as
 * the edit's own page has it: its ops folded give that page's ids in order, so each thing is found
 * there by its id.
 */
function withAmong(
  page: IdText,
  edit: ScreenEdit,
  step: EditStep,
  ops: ReadonlyArray<Op>,
  given?: { readonly text: string; readonly tree: ScreenTree },
): ReadonlyArray<Op> {
  if (!ops.some((op) => op.op === "insert" || op.op === "move")) return ops;
  // The edit made once: where the caller made it already, its text and tree are taken as given.
  const made = given === undefined ? applyEdit(page.text, edit, null) : null;
  const written =
    given ??
    (made === null ? null : { text: made.text, tree: made.source?.tree ?? readScreen(made.text) });
  if (written === null) return ops;
  const { tree } = written;
  const order = elementOrder(tree);
  // Laid by the step's own stamp: a thing put in right before another person's new one, after
  // the same element, stands first, as every Mate lays it.
  const folded = pageNow("edit", page, [{ ...step, file: "edit", ops }]);
  if (folded.ids.size !== order.length) return ops;
  const nodeOf = new Map([...folded.ids].map(([at, id]) => [id, order[at]!] as const));
  return ops.map((op) => {
    if (op.op !== "insert" && op.op !== "move") return op;
    const node = nodeOf.get(op.id);
    const among = node === undefined ? undefined : amongWordsOf(written.text, tree, node);
    return among === undefined ? op : { ...op, among };
  });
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
    // A thing on a line of its own goes with its line: the fold lays it back on one, so its
    // undo gives the same bytes on a page that holds the ungroup. Spaces among words stay.
    const before = /\s*$/u.exec(piece.slice(0, a - from))![0];
    const cut = before.includes("\n") ? a - before.length : a;
    piece = piece.slice(0, cut - from) + piece.slice(b - from);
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
