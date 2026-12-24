/**
 * What each use of a component may set: a prop is an attribute of the component's `<template>`
 * whose value is its default (`title="Ceramic vase"`), or its choices with the first the default
 * (`look="Default | Tall"`). An element of the component stands for one by kind: its words are
 * `{title}`, its picture `src="{picture}"`, its colour `background-color: {colour}`, whether it shows
 * the root's `data-show-badge="{show-badge}"` (default `Shown`) with `in-data-[show-badge=Hidden]:hidden`
 * on it. A use
 * sets it as its own attribute: `<x-card title="Tall vase">`.
 */
import { applyEdit, editDeclarations } from "./edit.ts";
import type { NodeId, ScreenEdit, ScreenNode, ScreenTree, WordRun } from "./model.ts";
import { nodeSource, readScreen } from "./tree.ts";

/** A name as an attribute takes it: `Title` → `title`, `Hero image` → `hero-image`. */
const slugOf = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .replace(/^(?=\d)/u, "n-");

/** What of an element each use may set. */
export type PropKind = "words" | "picture" | "colour" | "shown";

/** Whether a thing shows: its default, and the value a use sets to hide it. Not a choice of looks. */
export const SHOWN = "Shown";
export const HIDDEN = "Hidden";

/** Attributes a template or an instance holds for itself: never a prop's name. */
const RESERVED = new Set(["class", "style", "id", "hidden", "slot", "name", "is", "lang", "dir"]);

const WORDS_ONLY = /^<[^>]*>\s*\{([\w-]+)\}\s*<\/[a-z][\w-]*>$/u;
const BOUND_VALUE = /^\{([\w-]+)\}$/u;

/** Whether an element's colour is its words' (a text) or its ground's. */
const colourProperty = (node: ScreenNode) =>
  /^(?:h[1-6]|p|span|a|strong|em|small|label|li|blockquote)$/u.test(node.tag)
    ? "color"
    : "background-color";

const rootOf = (tree: ScreenTree): ScreenNode | undefined =>
  tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");

const hiddenToken = (tree: ScreenTree, node: ScreenNode, name: string) =>
  `${rootOf(tree)?.id === node.id ? "" : "in-"}data-[${name}=${HIDDEN}]:hidden`;

/** The prop an element of a component stands for, by kind; null while it stands for none. */
export function boundPropOf(
  text: string,
  tree: ScreenTree,
  node: NodeId,
  kind: PropKind,
): string | null {
  const element = tree.nodes.get(node);
  const template = tree.nodes.get(tree.body);
  if (!element || !template) return null;
  const named = (name: string | undefined) =>
    name !== undefined && template.attributes.has(name) ? name : null;
  switch (kind) {
    case "words":
      return named(WORDS_ONLY.exec(nodeSource(text, tree, node).trim())?.[1]);
    case "picture":
      return named(BOUND_VALUE.exec(element.attributes.get("src")?.trim() ?? "")?.[1]);
    case "colour": {
      const style = element.attributes.get("style") ?? "";
      const property = colourProperty(element);
      return named(
        new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*\\{([\\w-]+)\\}`, "u").exec(style)?.[1],
      );
    }
    case "shown": {
      const token = (element.attributes.get("class") ?? "")
        .split(/\s+/u)
        .find((each) => /^(?:in-)?data-\[[\w-]+=Hidden\]:hidden$/u.test(each));
      return named(/data-\[([\w-]+)=/u.exec(token ?? "")?.[1]);
    }
  }
}

/** What each of a component's props stands for, and the element bound to it; a look has none. */
export function propBindingsOf(
  text: string,
): ReadonlyMap<string, { readonly kind: PropKind; readonly node: NodeId }> {
  const tree = readScreen(text);
  const bindings = new Map<string, { kind: PropKind; node: NodeId }>();
  for (const node of tree.nodes.keys()) {
    if (node === tree.body) continue;
    for (const kind of ["words", "picture", "colour", "shown"] as const) {
      const name = boundPropOf(text, tree, node, kind);
      if (name !== null && !bindings.has(name)) bindings.set(name, { kind, node });
    }
  }
  return bindings;
}

/** The name a new prop takes: after the element's own name, or its kind; one the template has not. */
export function freePropName(tree: ScreenTree, node: NodeId, kind: PropKind): string {
  const element = tree.nodes.get(node);
  const own = slugOf(element?.attributes.get("data-name") ?? "");
  // Unnamed words are called by what they say, as a design tool names a text layer: never
  // "Text 2" beside "Text 3". Words without letters (a price) take the kind.
  const said = (element?.text ?? "").trim().split(/\s+/u).slice(0, 3).join(" ");
  const saidName = /\p{L}.*\p{L}/u.test(said) ? slugOf(said) : "";
  const base =
    kind === "words"
      ? own || saidName || "text"
      : kind === "picture"
        ? own || "picture"
        : kind === "colour"
          ? own === ""
            ? "colour"
            : `${own}-colour`
          : own === ""
            ? "shown"
            : `show-${own}`;
  const taken = new Set(tree.nodes.get(tree.body)?.attributes.keys() ?? []);
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base}-${String(n)}`;
    if (!taken.has(name) && !RESERVED.has(name)) return name;
  }
}

/**
 * The edits to a component's file that let each use set an element's words, picture, colour or
 * whether it shows, as one prop named by itself; `current` is what it shows now, kept as the
 * prop's default. The prop it already stands for when it does; null when it cannot be one.
 */
export function bindingEdits(
  text: string,
  node: NodeId,
  kind: PropKind,
  current: string,
): { readonly name: string; readonly edits: ReadonlyArray<ScreenEdit> } | null {
  const tree = readScreen(text);
  const element = tree.nodes.get(node);
  const root = rootOf(tree);
  if (!element || !root || node === tree.body) return null;
  const bound = boundPropOf(text, tree, node, kind);
  if (bound !== null) return { name: bound, edits: [] };
  const name = freePropName(tree, node, kind);
  const onTemplate = (value: string): ScreenEdit => ({
    kind: "attribute",
    nodes: [tree.body],
    name,
    value,
  });
  switch (kind) {
    case "words":
      // Words with marks in them (`<em>`, `<br>`) are no prop: a use changes them in its own set.
      if (element.children.length > 0) return null;
      return {
        name,
        edits: [onTemplate(current), { kind: "words", node, runs: [`{${name}}`] }],
      };
    case "picture":
      if (element.tag !== "img") return null;
      return {
        name,
        edits: [
          onTemplate(current),
          { kind: "attribute", nodes: [node], name: "src", value: `{${name}}` },
        ],
      };
    case "colour":
      return {
        name,
        edits: [
          onTemplate(current),
          {
            kind: "attribute",
            nodes: [node],
            name: "style",
            value: editDeclarations(element.attributes.get("style") ?? "", {
              [colourProperty(element)]: `{${name}}`,
            }),
          },
        ],
      };
    case "shown": {
      const classes = element.attributes.get("class") ?? "";
      return {
        name,
        edits: [
          onTemplate(SHOWN),
          { kind: "attribute", nodes: [root.id], name: `data-${name}`, value: `{${name}}` },
          {
            kind: "attribute",
            nodes: [node],
            name: "class",
            value: `${classes} ${hiddenToken(tree, element, name)}`.trim(),
          },
        ],
      };
    }
  }
}

/**
 * The edits that take a prop away from what stands for it: the element shows its default again,
 * as its own, and the template no longer offers it. Null when it stands for none.
 */
export function unbindingEdits(
  text: string,
  node: NodeId,
  kind: PropKind,
): ReadonlyArray<ScreenEdit> | null {
  const tree = readScreen(text);
  const element = tree.nodes.get(node);
  const name = boundPropOf(text, tree, node, kind);
  if (!element || name === null) return null;
  const fallback = tree.nodes.get(tree.body)?.attributes.get(name) ?? "";
  const offTemplate: ScreenEdit = { kind: "attribute", nodes: [tree.body], name, value: null };
  switch (kind) {
    case "words":
      return [{ kind: "words", node, runs: [fallback] }, offTemplate];
    case "picture":
      return [{ kind: "attribute", nodes: [node], name: "src", value: fallback }, offTemplate];
    case "colour": {
      const style = editDeclarations(element.attributes.get("style") ?? "", {
        [colourProperty(element)]: fallback === "" ? null : fallback,
      });
      return [
        {
          kind: "attribute",
          nodes: [node],
          name: "style",
          value: style.replace(/[\s;]/gu, "") === "" ? null : style,
        },
        offTemplate,
      ];
    }
    case "shown": {
      const token = hiddenToken(tree, element, name);
      const classes = (element.attributes.get("class") ?? "")
        .split(/\s+/u)
        .filter((each) => each !== "" && each !== token)
        .join(" ");
      const root = rootOf(tree);
      return [
        { kind: "attribute", nodes: [node], name: "class", value: classes === "" ? null : classes },
        ...(root
          ? [{ kind: "attribute" as const, nodes: [root.id], name: `data-${name}`, value: null }]
          : []),
        offTemplate,
      ];
    }
  }
}

/**
 * The edits that give a component one look more, drawn beside its first: a choice of looks
 * (`look="Default | Look 2"`) the root carries, or one more choice where it has looks already.
 */
export function newLookEdits(
  text: string,
  looks: { readonly prop: string; readonly values: ReadonlyArray<string> } | null,
): { readonly look: string; readonly edits: ReadonlyArray<ScreenEdit> } | null {
  const tree = readScreen(text);
  const root = rootOf(tree);
  if (!root) return null;
  const values = looks?.values ?? ["Default"];
  let n = values.length + 1;
  while (values.includes(`Look ${String(n)}`)) n += 1;
  const look = `Look ${String(n)}`;
  const prop = looks?.prop ?? freeLookName(tree);
  return {
    look,
    edits: [
      { kind: "attribute", nodes: [tree.body], name: prop, value: [...values, look].join(" | ") },
      ...(root.attributes.has(`data-${prop}`)
        ? []
        : [
            {
              kind: "attribute" as const,
              nodes: [root.id],
              name: `data-${prop}`,
              value: `{${prop}}`,
            },
          ]),
    ],
  };
}

const freeLookName = (tree: ScreenTree) => {
  const taken = new Set(tree.nodes.get(tree.body)?.attributes.keys() ?? []);
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? "look" : `look-${String(n)}`;
    if (!taken.has(name)) return name;
  }
};

/**
 * Edits of a component's own card as its file takes them: words typed into an element that stands
 * for a prop are that prop's default, and the element keeps standing for it.
 */
export function cardEdits(
  text: string,
  edits: ReadonlyArray<ScreenEdit>,
): ReadonlyArray<ScreenEdit> {
  if (!edits.some((edit) => edit.kind === "words")) return edits;
  const tree = readScreen(text);
  return edits.map((edit): ScreenEdit => {
    if (edit.kind !== "words" || !edit.runs.every((run): run is string => typeof run === "string"))
      return edit;
    const name = boundPropOf(text, tree, edit.node, "words");
    return name === null
      ? edit
      : {
          kind: "attribute",
          nodes: [tree.body],
          name,
          value: (edit.runs as ReadonlyArray<WordRun & string>).join(""),
        };
  });
}

/** A file's text with edits made in turn; undefined when one of them cannot be. */
export function withEdits(text: string, edits: ReadonlyArray<ScreenEdit>): string | undefined {
  let next = text;
  for (const edit of edits) {
    const applied = applyEdit(next, edit);
    if (applied === null) return undefined;
    next = applied.text;
  }
  return next;
}
