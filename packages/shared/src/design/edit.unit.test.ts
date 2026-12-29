import { expect, it } from "vite-plus/test";

import { applyEdit, looseRuns } from "./edit.ts";
import type { NodeId, ScreenEdit, ScreenNode, ScreenTree, WordRun } from "./model.ts";
import { readScreen, readScreenSource, type ScreenSource } from "./tree.ts";
import { probesFor, splitVariants, tailwindClasses, utilitiesFor } from "./utilities.ts";

// --- Generated screens -------------------------------------------------------------------------

/** mulberry32: the same seed draws the same screens and edits on every run. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
type Draw = ReturnType<typeof random>;
const pick = <T>(draw: Draw, items: ReadonlyArray<T>): T =>
  items[Math.floor(draw() * items.length)]!;
const chance = (draw: Draw, p: number) => draw() < p;

const CLASSES = [
  "flex",
  "gap-4",
  "p-4",
  "px-6",
  "pl-2",
  "mt-8",
  "text-sm",
  "font-semibold",
  "text-slate-900",
  "bg-white",
  "rounded-lg",
  "md:pl-8",
  "lg:p-6",
  "max-md:pl-3",
  "min-[900px]:px-3",
  "2xl:pl-10",
  "dark:bg-slate-900",
  "md:mt-2",
  "hover:bg-slate-50",
  "card",
  "items-center",
  "leading-7",
  "w-full",
  "shadow-sm",
];
const WORDS = [
  "Plan",
  "your",
  "week",
  "with",
  "calm",
  "focus",
  "Start",
  "today",
  "Pricing",
  "Team",
  "Docs",
];

const words = (draw: Draw) =>
  Array.from({ length: 1 + Math.floor(draw() * 4) }, () => pick(draw, WORDS)).join(" ");

const attributesFor = (draw: Draw) => {
  const quote = chance(draw, 0.8) ? '"' : "'";
  const out: string[] = [];
  if (chance(draw, 0.6)) {
    const classes = [
      ...new Set(Array.from({ length: 1 + Math.floor(draw() * 4) }, () => pick(draw, CLASSES))),
    ];
    out.push(`class=${quote}${classes.join(" ")}${quote}`);
  } else if (chance(draw, 0.3)) {
    out.push(`style=${quote}color: #333; margin-top: 4px${chance(draw, 0.5) ? ";" : ""}${quote}`);
  }
  if (chance(draw, 0.2)) out.push(`data-name=${quote}${pick(draw, WORDS)}${quote}`);
  return out.length > 0 ? ` ${out.join(" ")}` : "";
};

const inline = (draw: Draw, depth: number): string => {
  const kind = pick(draw, ["text", "b", "a", "span", "img", "svg", "br", "em"]);
  if (kind === "text" || depth > 2) return words(draw);
  if (kind === "br") return pick(draw, ["<br>", "<br />"]);
  if (kind === "em") return `<em>${words(draw)} ${inline(draw, depth + 1)}</em>`;
  if (kind === "img") return `<img src="assets/a.png" alt="${pick(draw, WORDS)}">`;
  if (kind === "svg") return `<svg viewBox="0 0 24 24"><path d="M0 0h24"/></svg>`;
  const href = kind === "a" ? ' href="#"' : "";
  return `<${kind}${href}${attributesFor(draw)}>${words(draw)}</${kind}>`;
};

const block = (draw: Draw, indent: string, unit: string, depth: number): string => {
  const kind =
    depth > 3
      ? "p"
      : pick(draw, ["div", "section", "p", "p", "ul", "h2", "x-button", "comment", "empty"]);
  if (kind === "comment") return `${indent}<!-- ${pick(draw, WORDS)} -->`;
  if (kind === "empty") return `${indent}<div${attributesFor(draw)}></div>`;
  if (kind === "x-button") return `${indent}<x-button label="${pick(draw, WORDS)}"></x-button>`;
  if (kind === "p" || kind === "h2") {
    const parts = Array.from({ length: 1 + Math.floor(draw() * 3) }, () => inline(draw, depth));
    return `${indent}<${kind}${attributesFor(draw)}>${parts.join(" ")}</${kind}>`;
  }
  if (kind === "ul") {
    const items = Array.from(
      { length: 1 + Math.floor(draw() * 3) },
      () => `${indent}${unit}<li>${words(draw)}</li>`,
    );
    return `${indent}<ul${attributesFor(draw)}>\n${items.join("\n")}\n${indent}</ul>`;
  }
  const children = Array.from({ length: 1 + Math.floor(draw() * 3) }, () =>
    block(draw, indent + unit, unit, depth + 1),
  );
  return `${indent}<${kind}${attributesFor(draw)}>\n${children.join("\n")}\n${indent}</${kind}>`;
};

const screen = (draw: Draw) => {
  const unit = pick(draw, ["  ", "    ", "\t"]);
  const children = Array.from({ length: 2 + Math.floor(draw() * 4) }, () =>
    block(draw, unit, unit, 1),
  );
  return `<!doctype html>\n<title>${pick(draw, WORDS)}</title>\n<meta name="viewport" content="width=${pick(draw, [390, 1440])}, height=900" />\n<body class="bg-white">\n${children.join("\n")}\n</body>\n`;
};

// --- What an edit may change, and how it reads back ------------------------------------------------

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const lineEnd = (text: string, at: number) =>
  text.indexOf("\n", at) < 0 ? text.length : text.indexOf("\n", at);

/** Every byte before `from` and after `to` of the old text stands unchanged in the new one. */
const keepsOutside = (before: string, after: string, from: number, to: number) =>
  after.startsWith(before.slice(0, from)) &&
  after.endsWith(before.slice(to)) &&
  after.length >= from + before.length - to;

const ownLines = (text: string, range: readonly [number, number]) =>
  /^[ \t]*$/.test(text.slice(lineStart(text, range[0]), range[0])) &&
  /^[ \t]*$/.test(text.slice(range[1], lineEnd(text, range[1])));

/** Only white space between a node and its neighbours (or its parent's edges). */
const clean = (text: string, tree: ScreenTree, node: ScreenNode) => {
  const parent = tree.nodes.get(node.parent!)!;
  const at = parent.children.indexOf(node.id);
  const before = at > 0 ? tree.nodes.get(parent.children[at - 1]!)!.range[1] : parent.startTag[1];
  const after =
    at < parent.children.length - 1
      ? tree.nodes.get(parent.children[at + 1]!)!.range[0]
      : parent.endTag
        ? parent.endTag[0]
        : parent.range[1];
  return (
    text.slice(before, node.range[0]).trim() === "" &&
    text.slice(node.range[1], after).trim() === ""
  );
};

const signature = (node: ScreenNode) =>
  `${node.tag}|${[...node.attributes].map(([name, value]) => `${name}=${value}`).join(",")}`;

/** The tree's nodes below the body, as signatures in reading order, leaving out the named subtrees. */
const signatures = (
  tree: ScreenTree,
  without: ReadonlySet<NodeId> = new Set(),
  skipping: NodeId | null = null,
) => {
  const out: string[] = [];
  const walk = (id: NodeId) => {
    if (without.has(id)) return;
    const node = tree.nodes.get(id)!;
    if (id !== tree.body && id !== skipping) out.push(signature(node));
    for (const child of node.children) walk(child);
  };
  walk(tree.body);
  return out;
};

const subtree = (tree: ScreenTree, id: NodeId): string[] => {
  const node = tree.nodes.get(id)!;
  return [signature(node), ...node.children.flatMap((child) => subtree(tree, child))];
};

const inner = (tree: ScreenTree) => [...tree.nodes.values()].filter((node) => node.parent !== null);

/** Elements whose content is words: HTML closes them before a block. Kept out of the generated drops. */
const PHRASING = new Set(["p", "h2", "span", "a", "b", "em"]);
const INLINE = new Set(["span", "a", "b", "img", "svg", "em", "br"]);

const STYLES: ReadonlyArray<readonly [string, string]> = [
  ["padding-left", "16px"],
  ["padding-left", "17px"],
  ["padding", "8px 16px"],
  ["margin-top", "-8px"],
  ["color", "var(--color-brand)"],
  ["background-color", "#123456"],
  ["font-size", "14px"],
  ["display", "flex"],
  ["gap", "8px"],
  ["border-radius", "8px"],
  ["opacity", "0.5"],
  ["box-shadow", "0 1px 2px rgba(0, 0, 0, 0.1)"],
  ["mask-type", "alpha"],
];

/** Whether an element sets a property at all, in its classes or its `style`. */
const setsProperty = (node: ScreenNode, property: string, width: number) => {
  const tailwind = tailwindClasses(null);
  const classes = (node.attributes.get("class") ?? "").split(/\s+/).filter(Boolean);
  const declared = new RegExp(`(^|;)\\s*${property}\\s*:`, "i").test(
    node.attributes.get("style") ?? "",
  );
  return (
    declared ||
    classes.some(
      (token) =>
        strengthAt(token, width) !== null &&
        probesFor(property).some((probe) => tailwind.isReplacedBy(bare(token), probe)),
    )
  );
};

interface Trial {
  readonly edit: ScreenEdit;
  /** The bytes it may touch. */
  readonly zone: readonly [number, number];
  readonly check: (after: ScreenTree, selection: ReadonlyArray<NodeId>, afterText: string) => void;
  /** The edit that gives the first text back, where one exists. */
  readonly inverse?:
    | ((
        after: string,
        afterTree: ScreenTree,
        selection: ReadonlyArray<NodeId>,
      ) => ScreenEdit | null)
    | undefined;
}

const trial = (draw: Draw, text: string, tree: ScreenTree): Trial | null => {
  const nodes = inner(tree);
  if (nodes.length === 0) return null;
  const node = pick(draw, nodes);
  const containers = [...tree.nodes.values()].filter(
    (candidate) => candidate.endTag !== null || candidate.parent === null,
  );
  const kind = pick(draw, [
    "style",
    "text",
    "attribute",
    "insert",
    "remove",
    "move",
    "duplicate",
    "wrap",
    "unwrap",
    "head",
    "words",
  ] as const);
  const lines = (from: number, to: number) =>
    [Math.max(0, lineStart(text, from) - 1), Math.min(text.length, lineEnd(text, to) + 1)] as const;

  switch (kind) {
    case "style": {
      const [property, value] = pick(draw, STYLES);
      const clear = chance(draw, 0.25);
      const had = setsProperty(node, property, tree.head.width);
      return {
        edit: { kind: "style", nodes: [node.id], set: { [property]: clear ? null : value } },
        zone: [node.startTag[0], node.startTag[1]],
        check: (after) => {
          const now = after.nodes.get(node.id)!;
          expect(signatures(after).length).toBe(signatures(tree).length);
          const classes = (now.attributes.get("class") ?? "").split(/\s+/).filter(Boolean);
          const declared = declarations(now.attributes.get("style") ?? "");
          const tailwind = tailwindClasses(null);
          const width = tree.head.width;
          // What wins on the screen: among the classes whose widths all apply, the strongest that sets it.
          const setters = classes.filter(
            (token) =>
              strengthAt(token, width) !== null &&
              probesFor(property).some((probe) => setsAlike(tailwind, bare(token), probe)),
          );
          const top = Math.max(-1, ...setters.map((token) => strengthAt(token, width)!));
          const winners = setters.filter((token) => strengthAt(token, width) === top);
          if (clear) {
            const left = classes.filter(
              (token) =>
                strengthAt(token, width) !== null &&
                probesFor(property).some((probe) => tailwind.isReplacedBy(bare(token), probe)),
            );
            expect(left).toEqual([]);
            expect(declared.has(property)).toBe(false);
          } else if (declared.has(property)) {
            expect(declared.get(property)).toBe(value);
          } else {
            const intended = utilitiesFor(property, value);
            const written = winners.filter((token) => intended.includes(bare(token)));
            expect(written.length).toBe(intended.length);
            // Nothing as strong that sets the same thing stands beside it.
            const rivals = winners.filter(
              (token) =>
                !written.includes(token) &&
                intended.some((utility) => tailwind.isReplacedBy(bare(token), utility)),
            );
            expect(rivals).toEqual([]);
          }
        },
        inverse:
          had || clear
            ? undefined
            : () => ({ kind: "style", nodes: [node.id], set: { [property]: null } }),
      };
    }
    case "text": {
      const target = nodes.find(
        (candidate) =>
          candidate.text !== null &&
          candidate.children.length === 0 &&
          candidate.endTag &&
          candidate.tag !== "x-button",
      );
      if (!target) return null;
      const next = `${words(draw)}${chance(draw, 0.3) ? ` & <${pick(draw, WORDS)}>` : ""}${chance(draw, 0.3) ? `\n${words(draw)}` : ""}`;
      const plain = /^[\w ]+$/.test(text.slice(target.startTag[1], target.endTag![0]));
      const lines = (words: string): ReadonlyArray<WordRun> =>
        words
          .split("\n")
          .flatMap((line, at) => (at === 0 ? [line] : [{ break: true as const }, line]));
      return {
        edit: { kind: "words", node: target.id, runs: lines(next) },
        zone: [target.startTag[1], target.endTag![0]],
        check: (after) => expect(after.nodes.get(target.id)!.text).toBe(next),
        inverse: plain
          ? () => ({ kind: "words", node: target.id, runs: lines(target.text!) })
          : undefined,
      };
    }
    case "attribute": {
      const name = pick(draw, ["data-name", "id", "title", "aria-label"]);
      const value = chance(draw, 0.2)
        ? null
        : pick(draw, ["Hero", 'Say "hi"', "Tom & Jerry", "a'b", ""]);
      const old = node.attributes.get(name);
      return {
        edit: { kind: "attribute", nodes: [node.id], name, value },
        zone: [node.startTag[0], node.startTag[1]],
        check: (after) =>
          expect(after.nodes.get(node.id)!.attributes.get(name)).toBe(value ?? undefined),
        // A removed attribute comes back quoted as the tag's others are, or with `"` when it was alone.
        inverse:
          old === "" ||
          (value === null &&
            old !== undefined &&
            !text.slice(...node.startTag).includes(`${name}="`))
            ? undefined
            : () => ({ kind: "attribute", nodes: [node.id], name, value: old ?? null }),
      };
    }
    case "insert": {
      const parent = pick(draw, containers);
      if (
        parent.tag === "x-button" ||
        parent.tag === "svg" ||
        PHRASING.has(parent.tag) ||
        (parent.children.length === 0 && parent.text !== null)
      )
        return null;
      const html = chance(draw, 0.5)
        ? `<p class="text-sm">${words(draw)}</p>`
        : `<div class="flex gap-2">\n  <span>${words(draw)}</span>\n  <b>${words(draw)}</b>\n</div>`;
      const index = Math.floor(draw() * (parent.children.length + 2));
      const at = Math.min(index, parent.children.length);
      return {
        edit: { kind: "insert", parent: parent.id, index, html },
        zone: [parent.startTag[1], parent.endTag ? parent.endTag[0] : parent.range[1]],
        check: (after, selection) => {
          expect(selection.length).toBe(1);
          const placed = after.nodes.get(selection[0]!)!;
          const parentNow = after.nodes.get(placed.parent!)!;
          expect(signature(parentNow)).toBe(signature(parent));
          expect(parentNow.children.indexOf(placed.id)).toBe(at);
          expect(signatures(after, new Set([placed.id]))).toEqual(signatures(tree));
        },
        inverse: (_after, _tree, selection) => ({ kind: "remove", nodes: [...selection] }),
      };
    }
    case "remove": {
      return {
        edit: { kind: "remove", nodes: [node.id] },
        zone: lines(node.range[0], node.range[1]),
        check: (after) => expect(signatures(after)).toEqual(signatures(tree, new Set([node.id]))),
      };
    }
    case "move": {
      const targets = containers.filter(
        (candidate) =>
          candidate.id !== node.id &&
          candidate.tag !== "x-button" &&
          !(PHRASING.has(candidate.tag) && !INLINE.has(node.tag)) &&
          (candidate.tag === "svg") === (node.tag === "path") &&
          !(
            candidate.tag === node.tag &&
            (node.tag === "li" || node.tag === "a" || node.tag === "p")
          ) &&
          !(candidate.tag === "ul" && node.tag !== "li") &&
          !(candidate.children.length === 0 && candidate.text !== null) &&
          !isInside(tree, candidate.id, node.id),
      );
      if (targets.length === 0) return null;
      const parent = pick(draw, targets);
      // A gap among the children as they stand before the move; where the node ends up among them after.
      const gap = Math.floor(draw() * (parent.children.length + 1));
      const index = gap - (parent.children.slice(0, gap).includes(node.id) ? 1 : 0);
      const oldParent = tree.nodes.get(node.parent!)!;
      const oldIndex = oldParent.children.indexOf(node.id);
      const zones = [
        node.range[0],
        node.range[1],
        parent.startTag[1],
        parent.endTag ? parent.endTag[0] : parent.range[1],
      ];
      return {
        edit: { kind: "move", nodes: [node.id], parent: parent.id, index: gap },
        zone: lines(Math.min(...zones), Math.max(...zones)),
        check: (after, selection) => {
          expect(selection.length).toBe(1);
          const moved = after.nodes.get(selection[0]!)!;
          expect(subtree(after, moved.id)).toEqual(subtree(tree, node.id));
          const parentNow = after.nodes.get(moved.parent!)!;
          expect(signature(parentNow)).toBe(signature(parent));
          expect(parentNow.children.indexOf(moved.id)).toBe(index);
          expect(signatures(after, new Set([moved.id]))).toEqual(
            signatures(tree, new Set([node.id])),
          );
        },
        // Inline, the white space between siblings is no one's: only a move between lines of their own undoes exactly.
        inverse: (after, afterTree, selection) => {
          const moved = afterTree.nodes.get(selection[0]!)!;
          if (!ownLines(text, node.range) || !ownLines(after, moved.range)) return null;
          // A comment beside it belongs to no element: a move away and back may leave it on either side.
          if (!clean(text, tree, node) || !clean(after, afterTree, moved)) return null;
          // The old parent in the new text: the node that now stands where its signature and order say.
          const before = [...tree.nodes.values()].filter(
            (candidate) => signature(candidate) === signature(oldParent),
          );
          const now = [...afterTree.nodes.values()].filter(
            (candidate) => signature(candidate) === signature(oldParent),
          );
          if (before.length !== 1 || now.length !== 1) return null;
          const at = now[0]!.children.indexOf(moved.id);
          const back = at >= 0 && at < oldIndex ? oldIndex + 1 : oldIndex;
          return { kind: "move", nodes: [moved.id], parent: now[0]!.id, index: back };
        },
      };
    }
    case "duplicate":
      return {
        edit: { kind: "duplicate", nodes: [node.id] },
        zone: lines(node.range[0], node.range[1]),
        check: (after, selection) => {
          expect(selection.length).toBe(1);
          expect(subtree(after, selection[0]!)).toEqual(subtree(tree, node.id));
          expect(signatures(after, new Set(selection))).toEqual(signatures(tree));
        },
        inverse: (_after, _tree, selection) => ({ kind: "remove", nodes: [...selection] }),
      };
    case "wrap": {
      const parent = tree.nodes.get(node.parent!)!;
      const from = parent.children.indexOf(node.id);
      const count = 1 + Math.floor(draw() * Math.min(3, parent.children.length - from));
      const wrapped = parent.children.slice(from, from + count);
      const first = tree.nodes.get(wrapped[0]!)!;
      const last = tree.nodes.get(wrapped.at(-1)!)!;
      return {
        edit: {
          kind: "wrap",
          nodes: wrapped,
          style: chance(draw, 0.5) ? { display: "flex", gap: "8px" } : {},
        },
        zone: lines(first.range[0], last.range[1]),
        check: (after, selection) => {
          expect(selection.length).toBe(1);
          const wrapper = after.nodes.get(selection[0]!)!;
          expect(wrapper.children.flatMap((child) => subtree(after, child))).toEqual(
            wrapped.flatMap((id) => subtree(tree, id)),
          );
          expect(signatures(after, new Set(), wrapper.id)).toEqual(signatures(tree));
        },
        // Words between the wrapped elements come out of the group as an element of their own:
        // the ungroup is the inverse only where none stand between them.
        ...(wrapped
          .slice(1)
          .some(
            (id, at) =>
              text
                .slice(tree.nodes.get(wrapped[at]!)!.range[1], tree.nodes.get(id)!.range[0])
                .trim() !== "",
          )
          ? {}
          : {
              inverse: (_after: string, _tree: ScreenTree, selection: ReadonlyArray<NodeId>) => ({
                kind: "unwrap" as const,
                node: selection[0]!,
              }),
            }),
      };
    }
    case "unwrap": {
      const target = nodes.find(
        (candidate) =>
          candidate.endTag !== null &&
          candidate.children.length > 0 &&
          candidate.tag !== "x-button" &&
          candidate.tag !== "p" &&
          candidate.tag !== "svg" &&
          // Loose words come out as elements of their own: a case of their own holds that.
          looseRuns(text, tree.nodes, candidate.id).length === 0,
      );
      if (!target) return null;
      return {
        edit: { kind: "unwrap", node: target.id },
        zone: lines(target.range[0], target.range[1]),
        check: (after, selection) => {
          expect(selection.length).toBe(target.children.length);
          expect(signatures(after)).toEqual(signatures(tree, new Set(), target.id));
        },
      };
    }
    case "words": {
      const typables = nodes.filter((candidate) => candidate.typable && candidate.endTag !== null);
      if (typables.length === 0) return null;
      const target = pick(draw, typables);
      const source = readScreenSource(text);
      const before = runsOf(source, target.id);
      const change = pick(draw, ["same", "words", "words", "drop", "break"] as const);
      const runs = change === "same" ? before : mutate(draw, before, change);
      if (runs === null) return null;
      const [from, to] = [target.startTag[1], target.endTag![0]];
      const plain = /^[\w ]*$/.test(text.slice(from, to).replace(/<[^>]*>/g, ""));
      return {
        edit: { kind: "words", node: target.id, runs },
        zone: [from, to],
        check: (_after, _selection, afterText) => {
          if (change === "same") {
            expect(afterText).toBe(text);
            return;
          }
          // What the element holds now reads as what was typed: the same elements, the same words.
          const afterSource = readScreenSource(afterText);
          expect(flatten(afterSource.tree, runsOf(afterSource, target.id))).toBe(
            flatten(tree, runs),
          );
        },
        inverse:
          change === "words" && plain
            ? (_afterText, afterTree) => {
                // The same elements, in the same order, under their ids in the new text.
                const ids = descendants(tree, target.id);
                const now = descendants(afterTree, target.id);
                if (ids.length !== now.length) return null;
                const rename = new Map(ids.map((id, index) => [id, now[index]!]));
                return { kind: "words", node: target.id, runs: renamed(before, rename) };
              }
            : undefined,
      };
    }
    case "head": {
      const next = {
        title: `${pick(draw, WORDS)} & co`,
        width: pick(draw, [390, 768, 1280]),
        height: chance(draw, 0.5) ? null : 800,
      };
      return {
        edit: { kind: "head", ...next },
        zone: [0, tree.nodes.get(tree.body)!.startTag[0]],
        check: (after) => expect(after.head).toEqual(next),
        inverse: () => ({
          kind: "head",
          title: tree.head.title,
          width: tree.head.width,
          height: tree.head.height,
        }),
      };
    }
  }
};

const isInside = (tree: ScreenTree, node: NodeId, ancestor: NodeId) => {
  let at = tree.nodes.get(node)?.parent ?? null;
  while (at !== null) {
    if (at === ancestor) return true;
    at = tree.nodes.get(at)?.parent ?? null;
  }
  return false;
};

/** What a typable element holds, as the canvas would send it back untouched. */
const runsOf = (source: ScreenSource, id: NodeId): WordRun[] => {
  const ids = new Map([...source.elements].map(([node, element]) => [element, node]));
  const read = (element: NonNullable<ReturnType<ScreenSource["elements"]["get"]>>): WordRun[] =>
    element.childNodes.flatMap((child): WordRun[] => {
      if (child.nodeName === "#text") return [(child as { value: string }).value];
      if (!("tagName" in child)) return [];
      return [{ node: ids.get(child)!, runs: read(child) }];
    });
  return read(source.elements.get(id)!);
};

/** Runs as one line to compare: words with their spaces collapsed, elements as their tags. */
const flatten = (tree: ScreenTree, runs: ReadonlyArray<WordRun>): string => {
  const line = (held: ReadonlyArray<WordRun>): string =>
    held
      .map((run) => {
        if (typeof run === "string") return run;
        if ("break" in run) return "<br>";
        const node = tree.nodes.get(run.node)!;
        const open = `<${signature(node)}>`;
        return node.tag === "br" ? "<br>" : `${open}${line(run.runs)}</${node.tag}>`;
      })
      .join("");
  return line(runs)
    .replace(/\s+/g, " ")
    .replace(/ ?<br> ?/g, "<br>")
    .trim();
};

/** The runs with one change a person makes by typing. */
const mutate = (
  draw: Draw,
  runs: ReadonlyArray<WordRun>,
  change: "words" | "drop" | "break",
): WordRun[] | null => {
  const places: Array<{ list: WordRun[]; index: number }> = [];
  const copy = (held: ReadonlyArray<WordRun>): WordRun[] =>
    held.map((run) =>
      typeof run === "string" || "break" in run ? run : { node: run.node, runs: copy(run.runs) },
    );
  const root = copy(runs);
  const collect = (list: WordRun[]) =>
    list.forEach((run, index) => {
      if (
        change === "drop"
          ? typeof run !== "string" && !("break" in run)
          : typeof run === "string" && run.trim() !== ""
      ) {
        places.push({ list, index });
      }
      if (typeof run !== "string" && !("break" in run)) collect(run.runs as WordRun[]);
    });
  collect(root);
  if (places.length === 0) return null;
  const { list, index } = pick(draw, places);
  const old = list[index] as string;
  if (change === "drop") list.splice(index, 1);
  else if (change === "break") list.splice(index, 1, old.trimEnd(), { break: true }, words(draw));
  else
    list[index] =
      `${old.startsWith(" ") ? " " : ""}${words(draw)}${chance(draw, 0.3) ? " & <b>" : ""}${old.endsWith(" ") ? " " : ""}`;
  return root;
};

const descendants = (tree: ScreenTree, id: NodeId): NodeId[] =>
  tree.nodes.get(id)!.children.flatMap((child) => [child, ...descendants(tree, child)]);

const renamed = (runs: ReadonlyArray<WordRun>, names: ReadonlyMap<NodeId, NodeId>): WordRun[] =>
  runs.map((run) =>
    typeof run === "string" || "break" in run
      ? run
      : { node: names.get(run.node)!, runs: renamed(run.runs, names) },
  );

/** Tailwind 4's breakpoints: the spec's numbers, not the code's. */
const BREAKPOINTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };

/** How strongly a class applies at a width: min widths after max widths, wider later; null when it does not apply. */
const strengthAt = (token: string, width: number): number | null => {
  let strength = 0;
  for (const variant of splitVariants(token).variants.split(":").filter(Boolean)) {
    const arbitrary = /^min-\[(\d+)px\]$/.exec(variant)?.[1];
    const min = BREAKPOINTS[variant] ?? (arbitrary === undefined ? undefined : Number(arbitrary));
    const max = BREAKPOINTS[/^max-(.+)$/.exec(variant)?.[1] ?? ""];
    if (min !== undefined) {
      if (width < min) return null;
      strength = Math.max(strength, 2000 + min);
    } else if (max !== undefined) {
      if (width >= max) return null;
      strength = Math.max(strength, 1000 - max / 10);
    } else {
      return null;
    }
  }
  return strength;
};

const bare = (token: string) => splitVariants(token).utility;

/** Whether a utility sets what the probe sets, itself or as a shorthand of it. */
const setsAlike = (tailwind: ReturnType<typeof tailwindClasses>, utility: string, probe: string) =>
  tailwind.isReplacedBy(utility, probe) || tailwind.isReplacedBy(probe, utility);

/** A `style` attribute's declarations, the last of each property standing. */
const declarations = (style: string) =>
  new Map(
    style
      .split(";")
      .map((chunk) => /^\s*([\w-]+)\s*:\s*(.*?)\s*$/s.exec(chunk))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => [match[1]!.toLowerCase(), match[2]!] as const),
  );

// witness: packages/shared/src/design/edit.ts | if (end < text.length) return { from: start, to: end + 1, insert: "" }; → if (end < text.length) return { from: start, to: end, insert: "" };
it("DSG-SPLICE: A hand edit changes only the bytes of what it touches, reads back as meant, and its inverse gives the first text back", () => {
  let edits = 0;
  let inverses = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const draw = random(seed);
    const text = screen(draw);
    const tree = readScreen(text);
    for (let round = 0; round < 6; round++) {
      const planned = trial(draw, text, tree);
      if (!planned) continue;
      const applied = applyEdit(text, planned.edit);
      const where = `seed ${seed} round ${round} ${JSON.stringify(planned.edit)}`;
      expect(applied, `${where}\n${text}`).not.toBeNull();
      expect(keepsOutside(text, applied!.text, planned.zone[0], planned.zone[1]), where).toBe(true);
      const after = readScreen(applied!.text);
      try {
        planned.check(after, applied!.selection, applied!.text);
      } catch (error) {
        throw new Error(`${where}\n${applied!.text}`, { cause: error });
      }
      edits++;
      const inverse = planned.inverse?.(applied!.text, after, applied!.selection);
      if (!inverse) continue;
      expect(
        applyEdit(applied!.text, inverse)?.text,
        `${where} inverse ${JSON.stringify(inverse)}`,
      ).toBe(text);
      inverses++;
    }
  }
  // The draw is seeded (276 edits, 184 inverses): a generator that stops drawing shows here. Fifty
  // screens draw every kind of edit; more only made the case slow on a busy machine.
  expect(edits).toBeGreaterThan(250);
  expect(inverses).toBeGreaterThan(160);
});

// witness: packages/shared/src/design/utilities.ts | if (Math.abs(step * lengths.step - size) < 0.001) return { negative, step: formatStep(step) }; → if (Math.abs(step * 4 - size) < 0.001) return { negative, step: formatStep(step) };
it("DSG-TAILWIND: A style goes into the element's Tailwind classes as the plainest utility that draws its very pixels at the design's own root and spacing step, at the strongest width that sets it on the screen, replacing only classes of that width that set the same thing", () => {
  const styled = (
    element: string,
    set: Record<string, string | null>,
    theme: string | null = null,
  ) =>
    /<div[^>]*>/.exec(
      applyEdit(
        `<body class="p-1">\n  ${element}</div>\n</body>`,
        { kind: "style", nodes: ["n1"], set },
        theme,
      )!.text,
    )![0];
  expect([
    styled('<div class="flex p-4 2xl:pl-8">', { "padding-left": "16px" }),
    styled('<div class="p-8 md:p-12 hover:pl-2">', { "padding-left": "20px" }),
    styled('<div class="pl-2 flex">', { "padding-left": "17px" }),
    styled('<div class="flex">', { "background-color": "var(--color-brand)" }),
    styled('<div class="pl-4 flex">', { padding: "8px" }),
    styled('<div class="text-sm leading-7">', { "font-size": "18px" }),
    styled(
      '<div class="rounded-card flex">',
      { "border-radius": "8px" },
      "@theme { --radius-card: 10px; }",
    ),
    styled('<div class="flex pl-4" style="padding-left: 3px; color: red">', {
      "padding-left": "8px",
    }),
    styled('<div class="flex mt-2">', { "margin-top": null }),
    styled(
      '<div class="w-10">',
      { width: "900px", padding: "16px" },
      "@theme { --spacing: 0.2rem; }",
    ),
    styled('<div class="p-1">', { padding: "20px" }, "html { font-size: 20px; }"),
    styled('<div class="text-sm">', { "font-size": "14px" }, "@theme { --text-sm: 0.875rem; }"),
  ]).toEqual([
    '<div class="flex p-4 2xl:pl-8 pl-4">',
    '<div class="p-8 md:p-12 hover:pl-2 md:pl-5">',
    '<div class="pl-[17px] flex">',
    '<div class="flex bg-brand">',
    '<div class="p-2 flex">',
    '<div class="text-[18px] leading-7">',
    '<div class="rounded-[8px] flex">',
    '<div class="flex pl-2" style="color: red">',
    '<div class="flex">',
    '<div class="w-[900px] p-5">',
    '<div class="p-4">',
    '<div class="text-[14px]">',
  ]);
});

// witness: packages/shared/src/design/edit.ts | if (said(going)) continue; → if (false) continue;
it("DSG-SAMEVALUE: A value set to what an element already says is no change, however its class writes it: a box moved to where it stands keeps `left-[240px]`, a margin set to its own `mt-[16px]` keeps it; breaks: the same 240px is written again as `left-60` and travels as a step that changes nothing", () => {
  const styled = (element: string, set: Record<string, string>) =>
    /<div[^>]*>/.exec(
      applyEdit(`<body class="relative">\n  ${element}</div>\n</body>`, {
        kind: "style",
        nodes: ["n1"],
        set,
      })!.text,
    )![0];
  expect([
    styled('<div class="absolute left-[240px] top-6">', { left: "240px" }),
    styled('<div class="mt-[16px]">', { "margin-top": "16px" }),
    styled('<div class="absolute left-60">', { left: "240px" }),
    styled('<div class="absolute left-[240px]">', { left: "244px" }),
  ]).toEqual([
    '<div class="absolute left-[240px] top-6">',
    '<div class="mt-[16px]">',
    '<div class="absolute left-60">',
    '<div class="absolute left-61">',
  ]);
});

// witness: packages/shared/src/design/edit.ts | if (expected === null ? now.parent !== null : now.startTag[0] !== expected) return null; → if (expected === null ? now.parent !== null : now.startTag[0] !== expected) continue;
it("DSG-REFUSE: An edit HTML itself would undo, as a list put inside a paragraph, is refused rather than written", () => {
  const text = `<body>\n  <p>Words</p>\n  <ul>\n    <li>One</li>\n  </ul>\n</body>`;
  expect([
    applyEdit(text, { kind: "move", nodes: ["n2"], parent: "n1", index: 0 }),
    applyEdit(text, { kind: "insert", parent: "n1", index: 0, html: "<div>Block</div>" }),
    applyEdit(text, { kind: "move", nodes: ["n0"], parent: "n1", index: 0 }),
  ]).toEqual([null, null, null]);
});

// witness: packages/shared/src/design/edit.ts | return at - parent.children.slice(0, at).filter((id) => moving.has(id)).length; → return at;
it("DSG-MOVE: A move's place is a gap among the children as they stand before it, and a move that changes nothing leaves the text as it is", () => {
  const text = `<body>\n  <ul>\n    <li>A</li>\n    <li>B</li>\n    <li>C</li>\n    <li>D</li>\n  </ul>\n</body>`;
  const ids = { A: "n2", B: "n3", C: "n4", D: "n5" } as const;
  const order = (nodes: ReadonlyArray<keyof typeof ids>, index: number) => {
    const applied = applyEdit(text, {
      kind: "move",
      nodes: nodes.map((name) => ids[name]),
      parent: "n1",
      index,
    });
    return applied === null
      ? null
      : [...applied.text.matchAll(/<li>(\w)<\/li>/g)].map((match) => match[1]).join("");
  };
  expect([
    order(["A"], 2),
    order(["B"], 2),
    order(["A"], 4),
    order(["D"], 1),
    order(["A", "C"], 4),
  ]).toEqual(["BACD", "ABCD", "BCDA", "ADBC", "BDAC"]);
  expect(applyEdit(text, { kind: "move", nodes: [ids.B], parent: "n1", index: 1 })?.text).toBe(
    text,
  );
});

// witness: packages/shared/src/design/edit.ts | if (before && typed !== null && same(typed, before.words)) { → if (before && typed !== null && typed === before.raw) {
it("DSG-WORDS: Typing in words that hold inline elements writes only the words anew, keeps each element's own tags, drops one left out, and refuses one from elsewhere", () => {
  const text = `<body>\n  <p class="lead">\n    Order <em class='soon'>before ten</em><br />today &copy; now\n  </p>\n  <h2>A <x-badge></x-badge></h2>\n</body>`;
  const tree = readScreen(text);
  expect([...tree.nodes.values()].map((node) => `${node.tag} ${node.typable}`)).toEqual([
    "body false",
    "p true",
    "em true",
    "br false",
    "h2 false",
    "x-badge false",
  ]);
  const typed = (runs: ReadonlyArray<WordRun>) =>
    applyEdit(text, { kind: "words", node: "n1", runs })?.text ?? null;
  const p = (written: string | null) => written && /<p[\s\S]*?<\/p>/.exec(written)![0];
  expect([
    typed([
      "Order ",
      { node: "n2", runs: ["before ten"] },
      { node: "n3", runs: [] },
      "today © now",
    ]) === text,
    p(
      typed([
        "Order ",
        { node: "n2", runs: ["after", { break: true }, "noon"] },
        { node: "n3", runs: [] },
        "today © now",
      ]),
    ),
    p(typed(["Order before ten", { node: "n3", runs: [] }, "tomorrow <3"])),
    typed(["Order ", { node: "n5", runs: [] }]),
  ]).toEqual([
    true,
    `<p class="lead">\n    Order <em class='soon'>after<br>noon</em><br />today &copy; now\n  </p>`,
    `<p class="lead">\n    Order before ten<br />tomorrow &lt;3\n  </p>`,
    null,
  ]);
});

// witness: packages/shared/src/design/utilities.ts | return [`font-${arbitrary(value).replace(/^\[/u, "[family-name:")}`]; → return [`font-${arbitrary(value)}`];
it("DSG-FONT-CLASS: A plain font chosen for an element set in one of the theme's fonts takes that font's class place, written as a family by name, and a font of the theme chosen back takes its place again; breaks: the headline keeps the theme's font beside the chosen one and nothing changes on the page", () => {
  const theme = `@theme {\n  --font-display: "Iowan Old Style", Georgia, serif;\n}\n`;
  const text = `<body><h1 class="font-display text-6xl">Plants</h1></body>`;
  const chosen = applyEdit(
    text,
    { kind: "style", nodes: ["n1"], set: { "font-family": '"Courier New"' } },
    theme,
  );
  expect(chosen?.text).toBe(
    `<body><h1 class="font-[family-name:&quot;Courier_New&quot;] text-6xl">Plants</h1></body>`,
  );
  const back = applyEdit(
    chosen!.text,
    { kind: "style", nodes: ["n1"], set: { "font-family": "var(--font-display)" } },
    theme,
  );
  expect(back?.text).toBe(text);
});

// witness: packages/shared/src/design/edit.ts | at = node.startTag[0] + 1 + written.length; → at = node.startTag[0] + 1 + node.tag.length;
it("DSG-TEMPLATE-ATTRIBUTE: A first attribute on a component's template, its first prop, goes after the tag's whole name, so the file stays whole", () => {
  const part = `<template>\n  <h1 class="text-[60px]">Plants</h1>\n</template>\n`;
  const set = (value: string) =>
    applyEdit(part, { kind: "attribute", nodes: ["n0"], name: "prop", value })?.text;
  expect([set(""), set("Words")]).toEqual([
    part.replace("<template>", "<template prop>"),
    part.replace("<template>", '<template prop="Words">'),
  ]);
});

// witness: packages/shared/src/design/tree.ts |   if (node.typable || node.mixed === true || node.line === true) return true; →   return node.typable || node.mixed === true;
it("DSG-WORDS-USE: Words are written in a component in use whose own content is words (a button's), and in what a use changes of one line, with every mark in them kept as written; a use that holds elements of its own takes no words; breaks: the words on a button take no cursor, or a headline changed in one use can be written once and never again", () => {
  const page = (inside: string) =>
    `<!doctype html>\n<title>Home</title>\n<body>\n  ${inside}\n</body>\n`;
  const button = page('<x-button data-go="cart.html">Shop the season</x-button>');
  expect(applyEdit(button, { kind: "words", node: "n1", runs: ["Shop now"] }, null)?.text).toBe(
    page('<x-button data-go="cart.html">Shop now</x-button>'),
  );
  const use = page(
    '<x-hero><x-set name="Title">Breakfast at <em class="text-brand">Ida\'s</em>.<br />Every weekend.</x-set></x-hero>',
  );
  expect(
    applyEdit(
      use,
      {
        kind: "words",
        node: "n2",
        runs: [
          "Lunch at ",
          { node: "n3", runs: ["Ida's own"] },
          ".",
          { node: "n4", runs: [] },
          "Every weekend.",
        ],
      },
      null,
    )?.text,
  ).toBe(
    page(
      '<x-hero><x-set name="Title">Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every weekend.</x-set></x-hero>',
    ),
  );
  const card = page("<x-card><p>Fresh bread</p></x-card>");
  expect(applyEdit(card, { kind: "words", node: "n1", runs: ["Bread"] }, null)).toBeNull();
});

// witness: packages/shared/src/design/edit.ts |       run.kept === true || →       false ||
it("DSG-WORDS-THINGS: In a line with a thing among its words (an icon before a button's words, a picture, a component) the words are written and the thing stays exactly as written; a box that holds other boxes is no such line; breaks: the words beside an icon take no cursor, or writing them empties the icon's drawing", () => {
  const icon = '<svg class="size-4" viewBox="0 0 16 16"><path d="M3 8h10" /></svg>';
  const page = (inside: string) =>
    `<!doctype html>\n<title>Home</title>\n<body>\n  ${inside}\n</body>\n`;
  const link = page(`<a class="inline-flex gap-2" href="#menu">${icon} See the menu</a>`);
  const tree = readScreen(link);
  expect([tree.nodes.get("n1")?.mixed, tree.nodes.get("n1")?.typable]).toEqual([true, false]);
  expect(
    applyEdit(
      link,
      { kind: "words", node: "n1", runs: [{ node: "n2", runs: [], kept: true }, " Today's menu"] },
      null,
    )?.text,
  ).toBe(page(`<a class="inline-flex gap-2" href="#menu">${icon} Today's menu</a>`));
  const box = readScreen(page("<div>Words <p>and a paragraph</p></div>"));
  expect(box.nodes.get("n1")?.mixed).toBeUndefined();
});

// witness: packages/shared/src/design/edit.ts | export const leadOf = (raw: string) => /^[ \t\n\f\r]*/u.exec(raw)![0]; → export const leadOf = (raw: string) => /^\s*/u.exec(raw)![0];
it("DSG-WORDS-EDGEBLANK: A no-break space a browser left at the edge of a typed line is one of its words, the page's own indentation around it is not: writing the line again keeps each once, and typing it away takes it away; breaks: every visit to a line that ends or begins with a typed space doubles those spaces, and the line walks off to the right", () => {
  const nb = "\u00a0";
  const page = (inside: string) =>
    `<!doctype html>\n<title>Home</title>\n<body>\n  <p>${inside}</p>\n</body>\n`;
  const typed = (inside: string, words: string) =>
    applyEdit(page(inside), { kind: "words", node: "n1", runs: [words] }, null)?.text;
  expect(typed(`${nb}${nb}Hi${nb}`, `${nb}${nb}Hi there${nb}`)).toBe(
    page(`${nb}${nb}Hi there${nb}`),
  );
  expect(typed(`\n    ${nb}Hi\n  `, `${nb}Hi there`)).toBe(page(`\n    ${nb}Hi there\n  `));
  expect(typed(`Hi${nb}`, "Hi")).toBe(page("Hi"));
});

// witness: packages/shared/src/design/edit.ts |   return { splices: [place, ...removals(context, nodes.slice(1))], selected: [[0, parentId]] }; →   return { splices: [place, ...removals(context, nodes)], selected: [[0, parentId]] };
it("DSG-ONE-LINE: Grouping, ungrouping, moving, moving into a box, duplicating and deleting on a page written in one line, with blanks, words or comments between its things, or with a thing starting in the middle of a line, change it as they change the same page with line breaks; breaks: ⌘G on a heading and a box of a page an agent wrote in one line does nothing", () => {
  const draw = random(212);
  interface Thing {
    readonly k: string;
    readonly kids: ReadonlyArray<Thing>;
  }
  const page = (body: string) =>
    `<!doctype html>\n<html>\n<head><title>T</title></head>\n<body class="relative">${body}</body>\n</html>\n`;
  const write = (
    things: ReadonlyArray<Thing>,
    between: ReadonlyArray<string>,
    lines: boolean,
    depth = 1,
  ): string => {
    const pad = "  ".repeat(depth);
    const written = things
      .map((thing, index) => {
        const inner =
          thing.kids.length === 0
            ? thing.k
            : `${write(thing.kids, [], lines, depth + 1)}${lines ? `\n${pad}` : ""}`;
        const html = `<div data-k="${thing.k}" class="absolute">${inner}</div>`;
        return lines ? `${between[index] ?? ""}\n${pad}${html}` : `${between[index] ?? ""}${html}`;
      })
      .join("");
    return lines && depth === 1 ? `${written}\n` : written;
  };
  /** What a page holds, its blanks left out: things, their words and comments, in order. */
  const shape = (text: string): string => {
    const tree = readScreen(text);
    const of = (id: NodeId): string => {
      const node = tree.nodes.get(id)!;
      const words = text
        .slice(...(node.endTag ? [node.startTag[1], node.endTag[0]] : [0, 0]))
        .replace(/<[^>]*>|\s+/gu, "");
      return `${node.attributes.get("data-k") ?? node.tag}(${node.children.map(of).join(",")}|${words})`;
    };
    const body = tree.nodes.get(tree.body)!;
    const between = text
      .slice(body.startTag[1], body.endTag![0])
      .replace(/<div[\s\S]*?>|<\/div>|\s+/gu, "");
    return `${body.children.map(of).join(",")}|${between}`;
  };
  const named = (text: string) => {
    const tree = readScreen(text);
    const ids = new Map<string, NodeId>();
    for (const node of tree.nodes.values()) {
      const k = node.attributes.get("data-k");
      if (k !== undefined) ids.set(k, node.id);
    }
    return { body: tree.body, id: (k: string) => ids.get(k)! };
  };
  const wrong: string[] = [];
  for (let round = 0; round < 300; round += 1) {
    let n = 0;
    const things: Thing[] = Array.from({ length: 2 + Math.floor(draw() * 5) }, () => ({
      k: `k${++n}`,
      kids: chance(draw, 0.35)
        ? Array.from({ length: 1 + Math.floor(draw() * 2) }, () => ({ k: `k${++n}`, kids: [] }))
        : [],
    }));
    const between = things.map((_, index) =>
      index === 0
        ? pick(draw, ["", " ", "Hi "])
        : pick(draw, ["", " ", " and ", "<!-- c -->", " <!-- c --> "]),
    );
    // Some things start in the middle of a line, others on their own, as an agent's page has it.
    const oneLine = write(things, between, false);
    const one = page(
      chance(draw, 0.5)
        ? oneLine.replace(/<\/div>( ?)<div data-k/gu, (whole, blank: string) =>
            chance(draw, 0.4) ? `</div>\n  ${blank}<div data-k` : whole,
          )
        : oneLine,
    );
    const lined = page(write(things, between, true));
    const top = things.map((thing) => thing.k);
    const boxes = things.filter((thing) => thing.kids.length > 0);
    const some = (most: number) => {
      const out = new Set<string>();
      const want = 1 + Math.floor(draw() * Math.min(most, top.length));
      while (out.size < want) out.add(pick(draw, top));
      return [...out];
    };
    const acts: Array<readonly [string, (page: ReturnType<typeof named>) => ScreenEdit]> = [];
    const grouped = some(3);
    acts.push(["group", (p) => ({ kind: "wrap", nodes: grouped.map(p.id), style: {} })]);
    const copied = some(2);
    acts.push(["duplicate", (p) => ({ kind: "duplicate", nodes: copied.map(p.id) })]);
    const gone = some(2);
    acts.push(["delete", (p) => ({ kind: "remove", nodes: gone.map(p.id) })]);
    const moved = pick(draw, top);
    const to = Math.floor(draw() * (top.length + 1));
    acts.push(["move", (p) => ({ kind: "move", nodes: [p.id(moved)], parent: p.body, index: to })]);
    if (boxes.length > 0) {
      const box = pick(draw, boxes);
      acts.push(["ungroup", (p) => ({ kind: "unwrap", node: p.id(box.k) })]);
      const into = top.filter((k) => k !== box.k);
      if (into.length > 0) {
        const thing = pick(draw, into);
        const at = Math.floor(draw() * (box.kids.length + 1));
        acts.push([
          "move into a box",
          (p) => ({ kind: "move", nodes: [p.id(thing)], parent: p.id(box.k), index: at }),
        ]);
      }
    }
    for (const [act, edit] of acts) {
      const asLines = applyEdit(lined, edit(named(lined)));
      const inOne = applyEdit(one, edit(named(one)));
      if (asLines === null || inOne === null || shape(asLines.text) !== shape(inOne.text))
        wrong.push(
          `${act} on ${one.slice(one.indexOf("<body"), one.indexOf("</body>"))}: ${inOne === null ? "nothing" : shape(inOne.text)}`,
        );
    }
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});

// witness: packages/shared/src/design/edit.ts | (typeof run === "string" ? textHtml(run, kept) : "<br>") → (typeof run === "string" ? textHtml(run) : "<br>")
it("DSG-EDIT-KEPTBLANKS: Words typed in what keeps its blanks (a pre, a class that says so) are written with their blanks and line breaks as typed; breaks: a person who indents a line of code on the canvas sees it fall back", () => {
  const page = (inner: string) => `<title>Home</title>\n<body>\n  ${inner}\n</body>\n`;
  for (const [tag, open] of [
    ["pre", "<pre>"],
    ["p", '<p class="whitespace-pre-wrap">'],
  ] as const)
    for (const typed of ["One   two", "One\n  two"]) {
      const text = page(`${open}One two</${tag}>`);
      const node = [...readScreen(text).nodes.values()].find((one) => one.tag === tag)!;
      expect(applyEdit(text, { kind: "words", node: node.id, runs: [typed] })?.text).toBe(
        page(`${open}${typed}</${tag}>`),
      );
    }
});
