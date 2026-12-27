/**
 * Components, in the web's own words. `parts/button.html` holds one `<template>`: its attributes
 * are the component's props, its `<slot>`s what an instance fills. `<x-button variant="ghost">`
 * is an instance; its own `class` and `style` land on the component's root.
 */
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

import { CONDITION_ATTRIBUTES } from "./io/conditions.ts";
import { MOVE_ATTRIBUTE, PRESS_ATTRIBUTES } from "./io/play.ts";

import { PARTS_FOLDER } from "./format.ts";
import type { DesignPart, PartProp } from "./model.ts";
import { isElement } from "./tree.ts";
import { probesFor, splitVariants, tailwindClasses } from "./utilities.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type TextNode = DefaultTreeAdapterTypes.TextNode;

/** An instance's tag names its part: `x-button` is `parts/button.html`. */
export const INSTANCE_PREFIX = "x-";

export const partNameOf = (tag: string): string | null =>
  tag.startsWith(INSTANCE_PREFIX) && tag.length > INSTANCE_PREFIX.length
    ? tag.slice(INSTANCE_PREFIX.length)
    : null;

export const partFileOf = (name: string): string => `${PARTS_FOLDER}${name}.html`;

/** A component's name, from its file alone (`parts/product-card.html` is `product-card`). */
export const nameOfFile = (file: string): string =>
  file
    .slice(file.lastIndexOf("/") + 1)
    .replace(/\.html?$/i, "")
    .toLowerCase();

/** The `<template>` a part's file holds; a file without one is read as if its whole text stood in one. */
const templateOf = (text: string): { attrs: Element["attrs"]; content: ParentNode } => {
  const fragment = parseFragment(text);
  const find = (parent: ParentNode): Element | null => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === "template") return child;
      const inner = find(child);
      if (inner) return inner;
    }
    return null;
  };
  const template = find(fragment);
  if (!template) return { attrs: [], content: fragment };
  return { attrs: template.attrs, content: (template as DefaultTreeAdapterTypes.Template).content };
};

/** `solid | ghost` lists choices, the first the default; any other value is free text and its default. */
const propOf = (name: string, value: string): PartProp => {
  const choices = value.includes("|")
    ? value
        .split("|")
        .map((choice) => choice.trim())
        .filter((choice) => choice !== "")
    : [];
  return choices.length > 1
    ? { name, choices, fallback: choices[0]! }
    : { name, choices: null, fallback: value.trim() };
};

const slotsOf = (parent: ParentNode, into: Set<string>) => {
  for (const child of parent.childNodes) {
    if (!isElement(child)) continue;
    if (child.tagName === "slot") into.add(child.attrs.find((a) => a.name === "name")?.value ?? "");
    slotsOf(child, into);
  }
  return into;
};

export const readPart = (file: string, text: string): DesignPart => {
  const template = templateOf(text);
  return {
    name: nameOfFile(file),
    file,
    props: template.attrs.map((attribute) => propOf(attribute.name, attribute.value)),
    slots: [...slotsOf(template.content, new Set())],
  };
};

/** Turns a selected element's source into a new part file and the instance that takes its place. */
export const makePart = (
  name: string,
  source: string,
): { readonly file: string; readonly text: string; readonly instance: string } => {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "part";
  const body = dedent(source.trim() === "" ? "" : source.replace(/^\s*\n/, "").trimEnd())
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  return {
    file: partFileOf(slug),
    text: `<template>\n${body}\n</template>\n`,
    instance: `<${INSTANCE_PREFIX}${slug}></${INSTANCE_PREFIX}${slug}>`,
  };
};

/** Takes the indentation every line shares away; the first line counts as it stands. */
export const dedent = (text: string): string => {
  const lines = text.split("\n");
  const indents = lines
    .filter((line) => line.trim() !== "")
    .map((line) => /^[ \t]*/.exec(line)![0].length);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  return lines
    .map((line) => line.slice(Math.min(common, /^[ \t]*/.exec(line)![0].length)))
    .join("\n");
};

const attribute = (element: Element, name: string) =>
  element.attrs.find((candidate) => candidate.name === name)?.value;

const setAttribute = (element: Element, name: string, value: string) => {
  const found = element.attrs.find((candidate) => candidate.name === name);
  if (found) found.value = value;
  else element.attrs.push({ name, value });
};

/** A copy of parse5 nodes that shares nothing with them. */
const cloneNode = <T extends ChildNode>(node: T, parent: ParentNode | null): T => {
  if (node.nodeName === "#text") {
    return { ...(node as TextNode), parentNode: parent } as T;
  }
  if (node.nodeName === "#comment") {
    return { ...node, parentNode: parent } as T;
  }
  const element = node as Element;
  const copy: Element = {
    ...element,
    attrs: element.attrs.map((a) => ({ ...a })),
    parentNode: parent,
    childNodes: [],
  };
  copy.childNodes = element.childNodes.map((child) => cloneNode(child, copy));
  if (element.tagName === "template") {
    const content = (element as DefaultTreeAdapterTypes.Template).content;
    const fragment: DefaultTreeAdapterTypes.DocumentFragment = {
      ...content,
      childNodes: [],
    };
    fragment.childNodes = content.childNodes.map((child) => cloneNode(child, fragment));
    (copy as DefaultTreeAdapterTypes.Template).content = fragment;
  }
  return copy as T;
};

const fillProps = (text: string, props: ReadonlyMap<string, string>) =>
  props.size === 0
    ? text
    : text.replace(
        /\{([a-z0-9_-]+)\}/gi,
        (whole, name: string) => props.get(name.toLowerCase()) ?? whole,
      );

/** What an instance draws, before any part inside it is put in. */
export interface Expansion {
  /** Its nodes, in place of the instance. */
  readonly nodes: ReadonlyArray<ChildNode>;
  /** The instance's own children, moved into the slots they fill: they belong to the screen, not the part. */
  readonly slotted: ReadonlySet<ChildNode>;
}

/**
 * Puts an instance's part in its place: props filled, slots filled with the instance's children
 * (or the slot's own fallback), the instance's `class`, `style` and press (`io/play.ts`) on the
 * part's root.
 */
export const expandInstance = (
  instance: Element,
  partText: string,
  options: {
    /**
     * A variable's value in the theme shown: a prop set to `var(--button-look)` takes it, so a
     * variant can follow the theme (solid in the base, ghost in the dark).
     */
    readonly variable?: (name: string) => string | null;
    /** What stands in a place for content left empty with no fallback: the canvas's drop spot. */
    readonly emptyPlace?: (slot: string) => ChildNode | null;
    /** The design's theme, for which classes an `x-set`'s classes take the place of. */
    readonly theme?: string | null;
    /**
     * Marks each element drawn from the part's own file with its node there (`data-part-node`),
     * for the canvas: a press inside an instance says which of the component's elements it is.
     */
    readonly partNodes?: boolean;
  } = {},
): Expansion => {
  const template = templateOf(partText);
  const props = new Map<string, string>();
  for (const prop of template.attrs.map((a) => propOf(a.name, a.value))) {
    const given = attribute(instance, prop.name);
    const pointed = given === undefined ? null : /^var\(\s*(--[\w-]+)\s*\)$/.exec(given.trim());
    const value = pointed === null ? given : options.variable?.(pointed[1]!);
    // A word variable's quotes are its CSS, not its value.
    props.set(prop.name, value == null ? prop.fallback : value.replace(/^(["'])(.*)\1$/s, "$2"));
  }

  // What the instance changes inside it (`x-set`), by the name of the element it changes.
  const sets = new Map<string, Element>();
  for (const child of instance.childNodes) {
    if (!isElement(child) || child.tagName !== SET_TAG) continue;
    const name = attribute(child, "name")?.trim();
    if (name) sets.set(name, child);
  }
  const byslot = new Map<string, ChildNode[]>();
  for (const child of instance.childNodes) {
    if (isElement(child) && child.tagName === SET_TAG) continue;
    const name = isElement(child) ? (attribute(child, "slot") ?? "") : "";
    byslot.set(name, [...(byslot.get(name) ?? []), child]);
  }
  const filled = (name: string) =>
    (byslot.get(name) ?? []).some(
      (node) =>
        isElement(node) || (node.nodeName === "#text" && (node as TextNode).value.trim() !== ""),
    );

  const slotted = new Set<ChildNode>();
  const fill = (parent: ParentNode) => {
    const next: ChildNode[] = [];
    for (const child of parent.childNodes) {
      if (child.nodeName === "#text") {
        (child as TextNode).value = fillProps((child as TextNode).value, props);
        next.push(child);
        continue;
      }
      if (!isElement(child)) {
        next.push(child);
        continue;
      }
      for (const a of child.attrs) a.value = fillProps(a.value, props);
      if (child.tagName === "slot") {
        const name = attribute(child, "name") ?? "";
        if (filled(name)) {
          for (const node of byslot.get(name) ?? []) {
            node.parentNode = parent;
            slotted.add(node);
            next.push(node);
          }
        } else {
          fill(child);
          const fallback = child.childNodes.some(
            (node) =>
              isElement(node) ||
              (node.nodeName === "#text" && (node as TextNode).value.trim() !== ""),
          );
          const spot = fallback ? null : (options.emptyPlace?.(name) ?? null);
          for (const node of spot === null ? child.childNodes : [spot]) {
            node.parentNode = parent;
            next.push(node);
          }
        }
        continue;
      }
      fill(child);
      next.push(child);
    }
    parent.childNodes = next;
  };

  const holder: DefaultTreeAdapterTypes.DocumentFragment = {
    nodeName: "#document-fragment",
    childNodes: [],
  };
  holder.childNodes = template.content.childNodes.map((child) => cloneNode(child, holder));
  if (options.partNodes) {
    // In reading order from n1, as the part's own file reads (its template is n0).
    let next = 1;
    const number = (parent: ParentNode) => {
      for (const child of parent.childNodes) {
        if (!isElement(child)) continue;
        setAttribute(child, PART_NODE_ATTRIBUTE, `n${String(next++)}`);
        number(child);
      }
    };
    number(holder);
  }
  fill(holder);
  if (sets.size > 0) applySets(holder, sets, options.theme ?? null);

  const root = holder.childNodes.find(isElement);
  if (root) {
    // The instance's own classes go over its root's by what they set, as an `x-set`'s do: a card
    // given another width (`w-[342px]`, `w-full`) takes it, whatever width the component says.
    const added = (attribute(instance, "class") ?? "").split(/\s+/u).filter(Boolean);
    if (added.length > 0) {
      const theme = options.theme ?? null;
      const kept = (attribute(root, "class") ?? "")
        .split(/\s+/u)
        .filter(Boolean)
        .filter((token) => !added.some((other) => classReplaces(theme, token, other)));
      setAttribute(root, "class", [...kept, ...added].join(" "));
    }
    const style = attribute(instance, "style")?.trim();
    if (style) {
      const base = attribute(root, "style")?.trim().replace(/;?$/, ";");
      setAttribute(root, "style", base ? `${base} ${style}` : style);
    }
    // What a press on the instance does in a prototype is the drawn root's to do, and so is its
    // moving to the next screen, and when it goes on or shows.
    for (const name of [...PRESS_ATTRIBUTES, ...CONDITION_ATTRIBUTES, MOVE_ATTRIBUTE]) {
      const value = attribute(instance, name);
      if (value !== undefined && !props.has(name)) setAttribute(root, name, value);
    }
  }
  return { nodes: holder.childNodes, slotted };
};

/** On the canvas, an element drawn from a component's file: its node in that file. */
export const PART_NODE_ATTRIBUTE = "data-part-node";

/** What an instance changes inside it: `<x-set name="Title">Ferns for shade</x-set>`. */
export const SET_TAG = "x-set";

/** The attributes of an `x-set` that are its own, not the element's. */
const SET_OWN = new Set(["name", "class", "style", "hidden"]);

/**
 * Each `x-set` on the element of its name, wherever it stands in the drawn part: its words in
 * place of the element's, its attributes (a picture's `src`) on it, its classes over the
 * element's own by what they set and its style after the element's, `hidden` hiding it. A name the part no longer has does nothing.
 */
const applySets = (
  holder: ParentNode,
  sets: ReadonlyMap<string, Element>,
  theme: string | null,
) => {
  const visit = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      const set = sets.get(attribute(child, "data-name") ?? "");
      if (set) {
        const words = set.childNodes.some(
          (node) =>
            isElement(node) ||
            (node.nodeName === "#text" && (node as TextNode).value.trim() !== ""),
        );
        if (words) child.childNodes = set.childNodes.map((node) => cloneNode(node, child));
        for (const a of set.attrs) if (!SET_OWN.has(a.name)) setAttribute(child, a.name, a.value);
        const added = (attribute(set, "class") ?? "").split(/\s+/u).filter(Boolean);
        if (added.length > 0) {
          const own = (attribute(child, "class") ?? "").split(/\s+/u).filter(Boolean);
          const kept = own.filter(
            (token) => !added.some((other) => classReplaces(theme, token, other)),
          );
          setAttribute(child, "class", [...kept, ...added].join(" "));
        }
        const style = attribute(set, "style")?.trim();
        if (style) {
          const own = attribute(child, "style")?.trim().replace(/;?$/u, ";");
          setAttribute(child, "style", own ? `${own} ${style}` : style);
        }
        if (attribute(set, "hidden") !== undefined) setAttribute(child, "hidden", "");
      }
      visit(child);
    }
  };
  visit(holder);
};

/** An instance's source as plain elements, its part's look kept: Detach. */
export const detachInstance = (instance: string, parts: ReadonlyMap<string, string>): string => {
  const element = parseFragment(instance).childNodes.find(isElement);
  const name = element ? partNameOf(element.tagName) : null;
  const partText = name ? parts.get(partFileOf(name)) : undefined;
  if (!element || partText === undefined) return instance;
  const indent = /^[ \t]*/.exec(instance)![0];
  const holder: DefaultTreeAdapterTypes.DocumentFragment = {
    nodeName: "#document-fragment",
    childNodes: [...expandInstance(element, partText).nodes],
  };
  return dedent(
    serialize(holder)
      .replace(/^\s*\n/, "")
      .trimEnd(),
  )
    .split("\n")
    .map((line, index) => (index === 0 || line !== "" ? `${indent}${line}` : line))
    .join("\n");
};

/**
 * A component's own content as its card draws it: each `{prop}` at the prop's default, in place,
 * so every element keeps the node its file reads it as.
 */
export const fillDefaults = (
  content: ParentNode,
  partText: string,
  chosen?: { readonly prop: string; readonly value: string } | null,
): void => {
  const props = new Map(
    templateOf(partText).attrs.map((a) => {
      const prop = propOf(a.name, a.value);
      const value = chosen?.prop === prop.name ? chosen.value : prop.fallback;
      return [prop.name.toLowerCase(), value] as const;
    }),
  );
  const fill = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (child.nodeName === "#text") {
        (child as TextNode).value = fillProps((child as TextNode).value, props);
      } else if (isElement(child)) {
        for (const a of child.attrs) a.value = fillProps(a.value, props);
        fill(child);
      }
    }
  };
  fill(content);
};

/**
 * A component's variants beyond the one its card draws first (`shown`, else its default): each
 * other choice of its first prop with choices.
 */
export const partVariants = (
  partText: string,
  shown?: string | null,
): ReadonlyArray<{ readonly prop: string; readonly value: string }> => {
  const varying = templateOf(partText)
    .attrs.map((a) => propOf(a.name, a.value))
    .find((prop) => prop.choices !== null);
  const first = shown != null && varying?.choices?.includes(shown) ? shown : varying?.choices?.[0];
  return (
    varying?.choices
      ?.filter((value) => value !== first)
      .map((value) => ({ prop: varying.name, value })) ?? []
  );
};

export { partWords } from "./naming.ts";

/** Whether a class sets a property, any variant before it aside: an instance's own look, named. */
export const classSets = (theme: string | null, token: string, property: string): boolean => {
  const { utility } = splitVariants(token);
  const tailwind = tailwindClasses(theme);
  return probesFor(property).some((probe) => tailwind.isReplacedBy(utility, probe));
};

/** Whether `other` takes `token`'s place: both set the same thing under the same variants. */
export const classReplaces = (theme: string | null, token: string, other: string): boolean => {
  const mine = splitVariants(token);
  const theirs = splitVariants(other);
  return (
    mine.variants === theirs.variants &&
    tailwindClasses(theme).isReplacedBy(mine.utility, theirs.utility)
  );
};

/**
 * Which file draws a component: the design's own first, else its library's. A component drawn
 * from the library finds the components inside it in the library only: no library of a library.
 */
export const partTextOf = (
  name: string,
  own: ReadonlyMap<string, string>,
  library: ReadonlyMap<string, string> | null,
  within: "own" | "library" = "own",
): { readonly text: string; readonly from: "own" | "library" } | undefined => {
  const file = partFileOf(name);
  const mine = within === "own" ? own.get(file) : undefined;
  if (mine !== undefined) return { text: mine, from: "own" };
  const theirs = library?.get(file);
  return theirs === undefined ? undefined : { text: theirs, from: "library" };
};

/** What a part is, by its name, its props as its template writes them, and what its template holds. */
interface PartSource {
  readonly name: string;
  readonly text: string;
}

/** A prop's value as a template writes it: its choices, or its default. */
const propText = (prop: PartProp): string =>
  prop.choices === null ? prop.fallback : prop.choices.join(" | ");

const escapeAttribute = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** What an element's children are that a reader sees: its elements, and words that are not blank. */
const significant = (parent: ParentNode): ReadonlyArray<ChildNode> =>
  parent.childNodes.filter(
    (child) =>
      isElement(child) || (child.nodeName === "#text" && (child as TextNode).value.trim() !== ""),
  );

/** Two nodes drawn alike: one tag, the same attributes but their classes, the same words. */
const alike = (a: ChildNode, b: ChildNode): boolean => {
  if (isElement(a) !== isElement(b)) return false;
  if (!isElement(a) || !isElement(b))
    return (a as TextNode).value.trim() === (b as TextNode).value.trim();
  if (a.tagName !== b.tagName) return false;
  const own = (element: Element) =>
    element.attrs
      .filter((attribute) => attribute.name !== "class")
      .map((attribute) => `${attribute.name}=${attribute.value}`)
      .toSorted()
      .join("\n");
  return own(a) === own(b);
};

const classesOf = (element: Element): ReadonlyArray<string> =>
  (element.attrs.find((attribute) => attribute.name === "class")?.value ?? "")
    .split(/\s+/u)
    .filter(Boolean);

/**
 * Several components as one whose `prop` chooses among them, each value one of them, in order:
 * its props all of theirs (the first to name one decides it). Where they are drawn alike their
 * elements are one, each class that differs written for its value alone (`data-[variant=ghost]:`,
 * the element marked with `data-variant="{variant}"`); beneath an element whose content differs,
 * each one's content stands for its value alone (hidden for the others). Null where even their
 * outermost elements are not alike: an instance's class lands on one root, which they must share.
 */
export function combinedPart(
  parts: ReadonlyArray<PartSource & { readonly value: string }>,
  prop: string,
): string | null {
  if (parts.length < 2) return null;
  const templates = parts.map((part) => templateOf(part.text));
  const roots = templates.map((template) => significant(template.content));
  if (roots.some((each) => each.length !== 1 || !isElement(each[0]!))) return null;
  if (roots.some((each) => !alike(each[0]!, roots[0]![0]!))) return null;
  const attribute = `data-${prop}`;
  const values = parts.map((part) => part.value);
  const mark = (element: Element) => {
    if (!element.attrs.some((each) => each.name === attribute))
      element.attrs.push({ name: attribute, value: `{${prop}}` });
  };
  const setClasses = (element: Element, classes: ReadonlyArray<string>) => {
    const own = element.attrs.find((each) => each.name === "class");
    if (classes.length === 0) element.attrs = element.attrs.filter((each) => each !== own);
    else if (own) own.value = classes.join(" ");
    else element.attrs.unshift({ name: "class", value: classes.join(" ") });
  };
  // The same element of each: one, its shared classes as they are, the others for their value.
  const merge = (each: ReadonlyArray<Element>) => {
    const base = each[0]!;
    const classes = each.map(classesOf);
    const shared = classes[0]!.filter((name) => classes.every((all) => all.includes(name)));
    const apart = classes.flatMap((all, at) =>
      all
        .filter((name) => !shared.includes(name))
        .map((name) => `data-[${prop}=${values[at]!}]:${name}`),
    );
    if (apart.length > 0) mark(base);
    setClasses(base, [...shared, ...apart]);
    const children = each.map(significant);
    const same =
      children.every((list) => list.length === children[0]!.length) &&
      children[0]!.every((child, at) => children.every((list) => alike(list[at]!, child)));
    if (same) {
      children[0]!.forEach((child, at) => {
        if (isElement(child)) merge(children.map((list) => list[at] as Element));
      });
      return;
    }
    // What each holds stands for its value alone.
    const stacked: ChildNode[] = [];
    children.forEach((list, at) => {
      for (const child of list) {
        // Words, and a place an instance fills (which leaves no element of its own), stand in a
        // span that can be hidden.
        const wrapped = !isElement(child) || child.tagName === "slot";
        const element: Element = !wrapped
          ? cloneNode(child as Element, base)
          : {
              nodeName: "span",
              tagName: "span",
              attrs: [],
              namespaceURI: base.namespaceURI,
              childNodes: [],
              parentNode: base,
            };
        if (wrapped) element.childNodes = [cloneNode(child, element)];
        mark(element);
        setClasses(element, [...classesOf(element), `not-data-[${prop}=${values[at]!}]:hidden`]);
        stacked.push({ nodeName: "#text", value: "\n", parentNode: base } as TextNode, element);
      }
    });
    base.childNodes = [
      ...stacked,
      { nodeName: "#text", value: "\n", parentNode: base } as TextNode,
    ];
  };
  merge(roots.map((each) => each[0] as Element));
  const props = new Map<string, string>([[prop, values.join(" | ")]]);
  for (const part of parts)
    for (const each of readPart(partFileOf(part.name), part.text).props)
      if (!props.has(each.name)) props.set(each.name, propText(each));
  const head = [...props].map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join("");
  const holder: DefaultTreeAdapterTypes.DocumentFragment = {
    nodeName: "#document-fragment",
    childNodes: templates[0]!.content.childNodes,
  };
  return `<template${head}>${serialize(holder).replace(/\s*$/u, "\n")}</template>\n`;
}
