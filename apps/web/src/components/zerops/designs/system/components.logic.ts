/**
 * Components a person runs by hand: where a new instance goes, what making one from a selection
 * writes, and the little page that shows a component's variants side by side.
 */
import type {
  DesignPart,
  NodeId,
  ScreenEdit,
  ScreenNode,
  ScreenTree,
} from "@t3tools/shared/design/model";
import {
  classSets,
  combinedPart,
  detachInstance,
  INSTANCE_PREFIX,
  makePart,
  partFileOf,
  partVariants,
  partWords,
} from "@t3tools/shared/design/parts";
import { applyEdit } from "@t3tools/shared/design/edit";
import { designFileKind, readManifest, writeManifest } from "@t3tools/shared/design/format";
import { nodeSource, readScreen, standsWide } from "@t3tools/shared/design/tree";

import type { CanvasSelection, DesignSession, FileChange } from "../designSession";

/**
 * What a drag from the components column carries: the component's tag (`x-button`). A drop of it
 * puts one instance where a moved element would land.
 */
export const COMPONENT_TYPE = "application/x-design-component";

const MANIFEST = "design.json";

/** Elements that hold no children of their own: an instance goes beside them, never in. */
const HOLDS_NOTHING = new Set([
  "img",
  "input",
  "br",
  "hr",
  "video",
  "iframe",
  "svg",
  "textarea",
  "select",
  "canvas",
  "p",
  "span",
  "a",
  "button",
  "label",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

const holdsChildren = (node: ScreenNode) =>
  !HOLDS_NOTHING.has(node.tag) && node.text === null && !node.tag.startsWith(INSTANCE_PREFIX);

/** Where a new instance goes: into the selected container, after a selected element, else at the end of the screen. */
export function instancePlace(
  selection: CanvasSelection,
  screens: ReadonlyArray<string>,
  treeOf: (screen: string) => ScreenTree | null,
): { readonly screen: string; readonly parent: NodeId; readonly index: number } | null {
  if (selection.kind === "nodes") {
    const tree = treeOf(selection.screen);
    const last = selection.nodes.at(-1);
    const node = last === undefined ? undefined : tree?.nodes.get(last);
    if (tree === null || node === undefined) return null;
    if (holdsChildren(node)) {
      return { screen: selection.screen, parent: node.id, index: node.children.length };
    }
    const parent = node.parent === null ? undefined : tree.nodes.get(node.parent);
    if (parent === undefined) return null;
    return {
      screen: selection.screen,
      parent: parent.id,
      index: parent.children.indexOf(node.id) + 1,
    };
  }
  const screen = selection.kind === "screens" ? selection.screens[0] : screens[0];
  const tree = screen === undefined ? null : treeOf(screen);
  if (screen === undefined || tree === null) return null;
  const body = tree.nodes.get(tree.body);
  return { screen, parent: tree.body, index: body?.children.length ?? 0 };
}

export const instanceOf = (part: DesignPart): string =>
  `<${INSTANCE_PREFIX}${part.name}></${INSTANCE_PREFIX}${part.name}>`;

const slugOf = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");

/**
 * What a new component is called before the person names it: by its own first words (its
 * heading's, else the first it says: "Release notes"), else by the part of a page its tag makes
 * it, else by the kind the layers see in it (a link drawn as a button is a button).
 */
const TAG_NAMES: Readonly<Record<string, string>> = {
  section: "section",
  article: "card",
  header: "header",
  footer: "footer",
  nav: "navigation",
  form: "form",
  ul: "list",
  ol: "list",
  li: "item",
};
const KIND_NAMES: Readonly<Partial<Record<ScreenNode["layer"]["kind"], string>>> = {
  button: "button",
  link: "link",
  heading: "heading",
  text: "text",
  picture: "picture",
  icon: "icon",
  field: "field",
  table: "table",
  shape: "shape",
};

/** An element's own first words, three at most: its first heading's, else the first it says. */
function firstWordsOf(tree: ScreenTree, id: NodeId): string | null {
  const said = (node: ScreenNode | undefined): ScreenNode | null => {
    if (node === undefined) return null;
    if ((node.text ?? "").trim() !== "") return node;
    for (const child of node.children) {
      const found = said(tree.nodes.get(child));
      if (found) return found;
    }
    return null;
  };
  const heading = (node: ScreenNode | undefined): ScreenNode | null => {
    if (node === undefined) return null;
    if (/^h[1-6]$/u.test(node.tag) && (node.text ?? "").trim() !== "") return node;
    for (const child of node.children) {
      const found = heading(tree.nodes.get(child));
      if (found) return found;
    }
    return null;
  };
  const root = tree.nodes.get(id);
  const words = ((heading(root) ?? said(root))?.text ?? "").trim().split(/\s+/u).slice(0, 3);
  const name = words
    .join(" ")
    .replace(/[^\p{L}\p{N} -]+/gu, "")
    .trim();
  return name === "" ? null : name;
}

/** What the drawing tools call what they draw (`useCanvasHands`): a tool's word, never a person's. */
const TOOL_NAMES = new Set(["Frame", "Rectangle", "Ellipse", "Star", "Polygon", "Path"]);

/** A name no component has yet: `card`, then `card-2`. */
export function freePartName(wanted: string, parts: ReadonlyArray<DesignPart>): string {
  const base = slugOf(wanted) || "component";
  const taken = new Set(parts.map((part) => part.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/**
 * A component made from one selected element: the new part file and, in the element's place, an
 * instance of it. One change: the caller writes both at once.
 */
export function madeComponent(input: {
  readonly screen: string;
  readonly text: string;
  readonly tree: ScreenTree;
  readonly node: NodeId;
  readonly parts: ReadonlyArray<DesignPart>;
  /** The design's theme, for which classes set which look. */
  readonly theme?: string | null;
}): {
  readonly file: string;
  readonly name: string;
  /** Where its instance stands: under `parent`, at `index`. */
  readonly parent: NodeId;
  readonly index: number;
  readonly edits: ReadonlyArray<ScreenEdit>;
  readonly files: ReadonlyArray<FileChange>;
} | null {
  const { tree, node: id } = input;
  const node = tree.nodes.get(id);
  const parent = node?.parent == null ? undefined : tree.nodes.get(node.parent);
  if (node === undefined || parent === undefined || id === tree.body) return null;
  // A drawing tool's own word for what it made (a Frame) is no name a person gave: its words
  // name it first.
  const given = node.attributes.get("data-name");
  const name = freePartName(
    (given !== undefined && !TOOL_NAMES.has(given.trim()) ? given : null) ??
      firstWordsOf(tree, id) ??
      given ??
      TAG_NAMES[node.tag] ??
      KIND_NAMES[node.layer.kind] ??
      "block",
    input.parts,
  );
  // How it stood in its screen (its place, its margins, its share of a row) stays with the
  // instance; the component is what it draws, so its card shows it whole.
  const apart = placementApart(node);
  // What it leaned on where it stood goes with it: the inherited look its ancestors gave it (a
  // section's face and ink, a pasted page's wrapper) and the screen's own rules it is drawn by.
  const leaned = leanedOn(tree, id, input.theme ?? null);
  const own = {
    class: [apart.own.class, ...leaned].filter((each) => each !== "").join(" "),
    style: apart.own.style,
  };
  const rules = rulesUsedBy(input.text, tree, id);
  const source = sourceWith(input.text, tree, id, own);
  // The rules stand after the element: the component's root is its first element.
  const made = makePart(name, rules === "" ? source : `${source}\n<style>${rules}</style>`);
  const instance = made.instance.replace(
    /^<([\w-]+)>/u,
    (_, tag: string) =>
      `<${tag}${apart.placed.class === "" ? "" : ` class="${apart.placed.class}"`}${apart.placed.style === "" ? "" : ` style="${apart.placed.style}"`}>`,
  );
  return {
    file: made.file,
    name,
    parent: parent.id,
    index: parent.children.indexOf(id),
    // Taken out, then its instance put where it stood: its parent precedes it, so its id holds.
    edits: [
      { kind: "remove", nodes: [id] },
      {
        kind: "insert",
        parent: parent.id,
        index: parent.children.indexOf(id),
        html: instance,
      },
    ],
    files: [
      {
        file: made.file,
        apply: (text) => (text === null ? made.text : undefined),
        refused: `A component named ${partWords(name)} was made meanwhile, so yours was not.`,
      },
    ],
  };
}

/** The looks an element takes from what holds it unless it says its own. */
const INHERITED_LOOK = [
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
] as const;

const classesOf = (node: ScreenNode | undefined) =>
  (node?.attributes.get("class") ?? "").split(/\s+/u).filter((token) => token !== "");

/**
 * The classes by which an element's ancestors, below the screen's body, give it a look it does
 * not say itself: for each inherited look, every class of the nearest ancestor that sets it.
 * The body is the screen's ground, which every screen of the design and a component's card wear.
 */
export function leanedOn(
  tree: ScreenTree,
  id: NodeId,
  theme: string | null,
): ReadonlyArray<string> {
  const node = tree.nodes.get(id);
  if (node === undefined) return [];
  const own = classesOf(node);
  const out = new Set<string>();
  for (const property of INHERITED_LOOK) {
    if (own.some((token) => classSets(theme, token, property))) continue;
    for (
      let at = node.parent === null ? undefined : tree.nodes.get(node.parent);
      at !== undefined && at.id !== tree.body;
      at = at.parent === null ? undefined : tree.nodes.get(at.parent)
    ) {
      const setting = classesOf(at).filter((token) => classSets(theme, token, property));
      if (setting.length === 0) continue;
      for (const token of setting) out.add(token);
      break;
    }
  }
  return [...out];
}

/**
 * The rules of the screen's own `<style>`s that name a class or an id the element or anything in
 * it carries: what it is drawn by there goes with it.
 */
export function rulesUsedBy(text: string, tree: ScreenTree, id: NodeId): string {
  const sheets = [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/giu)].map((each) => each[1]!);
  if (sheets.length === 0) return "";
  const names = new Set<string>();
  const visit = (at: NodeId) => {
    const node = tree.nodes.get(at);
    if (node === undefined) return;
    for (const token of classesOf(node)) names.add(`.${token}`);
    const own = node.attributes.get("id");
    if (own) names.add(`#${own}`);
    for (const child of node.children) visit(child);
  };
  visit(id);
  const used: string[] = [];
  for (const sheet of sheets) {
    for (const rule of sheet.replace(/\/\*[\s\S]*?\*\//gu, "").matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
      const selector = rule[1]!.trim();
      if (selector.startsWith("@")) continue;
      const named = [...selector.matchAll(/[.#][\w-]+/gu)].map((each) => each[0]);
      if (named.length > 0 && named.every((each) => names.has(each)))
        used.push(`${selector}{${rule[2]!.trim()}}`);
    }
  }
  return used.join("\n");
}

/** What says where an element stands in its parent, not what it draws: its utility, variants off. */
const PLACEMENT_UTILITY =
  /^-?(?:absolute|fixed|sticky|static|inset(?:-[xy])?-|top-|right-|bottom-|left-|start-|end-|translate-|z-|self-|justify-self-|place-self-|order-|col-(?:span|start|end)-|row-(?:span|start|end)-|grow|shrink|basis-|flex-(?:1|auto|initial|none)$|m[trblxyse]?-)/u;
const PLACEMENT_PROPERTY =
  /^(?:position|inset(?:-.+)?|top|right|bottom|left|translate|z-index|margin(?:-.+)?|align-self|justify-self|place-self|order|grid-(?:area|column|row)(?:-.+)?|flex|flex-grow|flex-shrink|flex-basis)$/u;

/** A class's utility with its variants (`md:`, `[&>p]:`) and its `!` taken off. */
const utilityOf = (token: string) =>
  token.replace(/^(?:\[[^\]]*\]:|[^:[\]]+:)*/u, "").replace(/^!|!$/gu, "");

/**
 * An element's classes and declarations apart: those that place it in its parent (`absolute
 * left-[120px]`, `mt-4`, `flex-1`), which an instance keeps, and its own, which its component
 * draws. A `relative` stays the component's: what it holds is placed against it.
 */
export function placementApart(node: ScreenNode): {
  readonly own: { readonly class: string; readonly style: string };
  readonly placed: { readonly class: string; readonly style: string };
} {
  const tokens = (node.attributes.get("class") ?? "").split(/\s+/u).filter((token) => token !== "");
  const declarations = (node.attributes.get("style") ?? "")
    .split(";")
    .map((each) => each.trim())
    .filter((each) => each !== "");
  const places = (declaration: string) =>
    PLACEMENT_PROPERTY.test(/^([\w-]+)\s*:/u.exec(declaration)?.[1]?.toLowerCase() ?? "") &&
    !/^position\s*:\s*relative/iu.test(declaration);
  const join = (each: ReadonlyArray<string>) => each.join("; ");
  return {
    own: {
      class: tokens.filter((token) => !PLACEMENT_UTILITY.test(utilityOf(token))).join(" "),
      style: join(declarations.filter((each) => !places(each))),
    },
    placed: {
      class: tokens.filter((token) => PLACEMENT_UTILITY.test(utilityOf(token))).join(" "),
      style: join(declarations.filter(places)),
    },
  };
}

/** An element's source with its class and style set to these. */
const sourceWith = (
  text: string,
  tree: ScreenTree,
  id: NodeId,
  own: { readonly class: string; readonly style: string },
): string => {
  let next = text;
  for (const name of ["class", "style"] as const) {
    const value = own[name] === "" ? null : own[name];
    if ((tree.nodes.get(id)?.attributes.get(name) ?? null) === value) continue;
    next = applyEdit(next, { kind: "attribute", nodes: [id], name, value })?.text ?? next;
  }
  return next === text ? nodeSource(text, tree, id) : nodeSource(next, readScreen(next), id);
};

/** How many variants a small picture shows at most, side by side; a bar shows its first alone. */
const VARIANTS_SHOWN = 3;

/** Whether a component is wide: its card spans the column, a small one stands two to a row. */
export function partIsWide(partText: string): boolean {
  const tree = readScreen(partText);
  const root = tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  return root !== undefined && standsWide(root);
}

/**
 * Scales the row of variants to the page, less a margin, at most half again its size: again whenever
 * it changes size, as its styles arrive. A transform, so the scaling never resizes what it watches.
 */
const FIT_VARIANTS = `addEventListener("DOMContentLoaded", () => {
  const row = document.querySelector("[data-variants]");
  if (!row) return;
  const fit = () => {
    const width = row.offsetWidth, height = row.offsetHeight;
    if (!width || !height) return;
    const scale = Math.min((innerWidth - 24) / width, (innerHeight - 20) / height, 1.5);
    row.style.transform = "scale(" + scale + ")";
  };
  new ResizeObserver(fit).observe(row);
});`;

/** A wide component is drawn on a page this wide, as a screen holds it, and stands at its own height. */
export const WIDE_PAGE_WIDTH = 1200;

/** What a wide component's page tells its card: its drawn height, under the card's own word. */
export const VARIANTS_HEIGHT = "variantsHeight";

/** Tells the card what height the component stands at on its page, again whenever it changes. */
const REPORT_HEIGHT = (word: string) => `addEventListener("DOMContentLoaded", () => {
  // The body's own height, never the window's: the card's frame is as tall as the card says.
  const say = () => parent.postMessage({ ${VARIANTS_HEIGHT}: Math.ceil(document.body.getBoundingClientRect().height), word: ${JSON.stringify(word)} }, "*");
  new ResizeObserver(say).observe(document.body);
});`;

/**
 * Every variant of a component side by side, as a small screen of its own: one instance per
 * choice of its first prop with choices, or the component alone. A small one's row of variants
 * is scaled to fill a small page, so a button reads as large as a whole card does. A wide one (a
 * bar, a section, a form) shows its first variant on a page a screen's width, at its own height,
 * which the page tells the card under `word`: the card is that tall, scaled to its width.
 */
export function variantsScreen(part: DesignPart, wide = false, word = ""): string {
  const varying = part.props.find((prop) => prop.choices !== null);
  const tag = `${INSTANCE_PREFIX}${part.name}`;
  const instances =
    varying?.choices == null
      ? [`<${tag}></${tag}>`]
      : varying.choices
          .slice(0, wide ? 1 : VARIANTS_SHOWN)
          .map((choice) => `<${tag} ${varying.name}="${choice}"></${tag}>`);
  if (wide) {
    return [
      "<!doctype html>",
      `<title>${part.name}</title>`,
      `<meta name="viewport" content="width=${WIDE_PAGE_WIDTH}" />`,
      `<script>${REPORT_HEIGHT(word)}</script>`,
      '<body class="p-6">',
      ...instances.map((instance) => `  ${instance}`),
      "</body>",
    ].join("\n");
  }
  return [
    "<!doctype html>",
    `<title>${part.name}</title>`,
    '<meta name="viewport" content="width=200, height=100" />',
    `<script>${FIT_VARIANTS}</script>`,
    // As tall as the picture and no taller: a component taller than it is centred, not pushed down.
    '<body class="flex h-screen items-center justify-center overflow-hidden">',
    '<div data-variants class="flex w-max shrink-0 items-center gap-3">',
    ...instances.map((instance) => `  ${instance}`),
    "</div>",
    "</body>",
  ].join("\n");
}

/**
 * What every page is recomposed by: each component's file and its text. A rename keeps the text
 * and changes the file, and the pages that use it must draw under the new name at once.
 */
export const partsKeyOf = (
  files: Iterable<{ readonly file: string; readonly text: string }>,
): ReadonlyArray<string> =>
  [...files].flatMap((each) =>
    designFileKind(each.file) === "part" ? [each.file, each.text] : [],
  );

/**
 * The component's root, named as the component was (`Card`, as making it named both), takes the
 * new name too: one thing, one name, on its card, its layer and in the list.
 */
function renamedRoot(text: string, from: string, to: string): string {
  const tree = readScreen(text);
  const root = tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  const own = root?.attributes.get("data-name");
  if (root === undefined || own === undefined) return text;
  if (own.trim().toLowerCase() !== partWords(from).toLowerCase()) return text;
  return (
    applyEdit(text, {
      kind: "attribute",
      nodes: [root.id],
      name: "data-name",
      value: partWords(to),
    })?.text ?? text
  );
}

/**
 * A component renamed: its file under its new name, and every instance's tag in every file that
 * uses it (`<x-card>` → `<x-plan-card>`). One change; the old file goes only as it was read.
 */
export function renamedComponent(input: {
  readonly part: DesignPart;
  readonly to: string;
  readonly files: ReadonlyMap<string, { readonly text: string }>;
}): {
  readonly name: string;
  readonly file: string;
  readonly files: ReadonlyArray<FileChange>;
} | null {
  const { part } = input;
  const name = slugOf(input.to);
  const text = input.files.get(part.file)?.text;
  if (name === "" || name === part.name || text === undefined) return null;
  const file = partFileOf(name);
  if (input.files.has(file)) return null;
  const tag = new RegExp(`(</?)${INSTANCE_PREFIX}${part.name}(?=[\\s/>])`, "gu");
  const retag = (words: string) => words.replace(tag, `$1${INSTANCE_PREFIX}${name}`);
  const users = [...input.files].filter(
    ([each, { text: words }]) => each !== part.file && retag(words) !== words,
  );
  return {
    name,
    file,
    files: [
      {
        file: part.file,
        apply: (now) => (now === text ? null : undefined),
        refused: `${partWords(part.name)} was changed meanwhile, so it was not renamed.`,
      },
      {
        file,
        apply: (now) => (now === null ? renamedRoot(retag(text), part.name, name) : undefined),
        refused: `A component named ${partWords(name)} was made meanwhile, so ${partWords(part.name)} was not renamed.`,
      },
      ...users.map(([each]) => ({
        file: each,
        apply: (now: string | null) => (now === null ? undefined : retag(now)),
        refused: `A screen that used ${partWords(part.name)} is gone, so it could not follow the new name.`,
      })),
      ...linkFollows(input.files, part.file, file),
    ],
  };
}

/**
 * The component's link to the app's file, following it: under its new file when it is renamed,
 * gone with it when it is deleted. Nothing while it has no link.
 */
function linkFollows(
  files: ReadonlyMap<string, { readonly text: string }>,
  from: string,
  to: string | null,
): ReadonlyArray<FileChange> {
  if (readManifest(files.get(MANIFEST)?.text ?? null).links[from] === undefined) return [];
  return [
    {
      file: MANIFEST,
      apply: (now) => {
        const manifest = readManifest(now);
        const link = manifest.links[from];
        // Unlinked meanwhile: nothing left to follow, and the rest of the change stands.
        if (link === undefined) return now ?? undefined;
        const links = Object.fromEntries(
          Object.entries(manifest.links).filter(([file]) => file !== from),
        );
        return writeManifest(now, {
          ...manifest,
          links: to === null ? links : { ...links, [to]: link },
        });
      },
      refused: "Its link to the app could not follow it.",
    },
  ];
}

/** The prop that chooses among combined components: the first word none of them uses already. */
const CHOOSER_WORDS = ["variant", "kind", "type", "look"] as const;

/**
 * Each component's value among those combined, and their name together: what their names share
 * at their start (`button-primary`, `button-ghost` → Button, `primary | ghost`), else the first's
 * name and each its own; a name that is the shared one whole is its `default`.
 */
function combinedNames(names: ReadonlyArray<string>): {
  readonly name: string;
  readonly values: ReadonlyArray<string>;
} {
  const words = names.map((name) => name.split("-"));
  let shared = 0;
  while (words.every((each) => each[shared] !== undefined && each[shared] === words[0]![shared]))
    shared += 1;
  if (shared === 0) return { name: names[0]!, values: names };
  const values = words.map((each) => each.slice(shared).join("-") || "default");
  return new Set(values).size === values.length
    ? { name: words[0]!.slice(0, shared).join("-"), values }
    : { name: names[0]!, values: names };
}

/**
 * Several components taken together as one, a variant each (`combinedPart`): the new file, their
 * own files gone, and every use of each an instance of the new one with its value
 * (`<x-button-ghost>` → `<x-button variant="ghost">`), its other props, words and class kept. One
 * change. Refused, with why, where their outermost elements are not drawn alike.
 */
export function combinedComponents(input: {
  readonly parts: ReadonlyArray<DesignPart>;
  readonly files: ReadonlyMap<string, { readonly text: string }>;
  /** Every component name the design can draw, its library's too. */
  readonly taken: ReadonlyArray<DesignPart>;
}):
  | {
      readonly kind: "combined";
      readonly name: string;
      readonly file: string;
      readonly files: ReadonlyArray<FileChange>;
    }
  | { readonly kind: "refused"; readonly why: string } {
  const { parts, files } = input;
  const texts = parts.map((part) => files.get(part.file)?.text);
  if (parts.length < 2 || texts.some((text) => text === undefined))
    return { kind: "refused", why: "Select two components or more to combine." };
  const prop =
    CHOOSER_WORDS.find((word) => parts.every((part) => !part.props.some((p) => p.name === word))) ??
    "variant";
  const names = combinedNames(parts.map((part) => part.name));
  const text = combinedPart(
    parts.map((part, at) => ({ name: part.name, text: texts[at]!, value: names.values[at]! })),
    prop,
  );
  if (text === null)
    return {
      kind: "refused",
      why: "Their outermost elements differ, so they cannot be one component.",
    };
  const own = new Set(parts.map((part) => part.name));
  const name = own.has(names.name)
    ? names.name
    : freePartName(
        names.name,
        input.taken.filter((part) => !own.has(part.name)),
      );
  const file = partFileOf(name);
  // Each use names its value, before its other attributes, under the new tag.
  const retag = (words: string) =>
    parts.reduce(
      (out, part, at) =>
        out
          .replace(
            new RegExp(`<${INSTANCE_PREFIX}${part.name}(?=[\\s/>])`, "gu"),
            `<${INSTANCE_PREFIX}${name} ${prop}="${names.values[at]!}"`,
          )
          .replace(
            new RegExp(`</${INSTANCE_PREFIX}${part.name}(?=[\\s>])`, "gu"),
            `</${INSTANCE_PREFIX}${name}`,
          ),
      words,
    );
  const users = [...files].filter(
    ([each, { text: words }]) =>
      !parts.some((part) => part.file === each) && retag(words) !== words,
  );
  const words = parts.map((part) => partWords(part.name)).join(", ");
  return {
    kind: "combined",
    name,
    file,
    files: [
      ...parts.flatMap((part, at) =>
        part.file === file
          ? []
          : [
              {
                file: part.file,
                apply: (now: string | null) => (now === texts[at] ? null : undefined),
                refused: `${partWords(part.name)} was changed meanwhile, so ${words} were not combined.`,
              },
              ...linkFollows(files, part.file, null),
            ],
      ),
      {
        file,
        apply: (now) =>
          now === null || parts.some((part, at) => part.file === file && now === texts[at])
            ? retag(text)
            : undefined,
        refused: `A component named ${partWords(name)} was made meanwhile, so ${words} were not combined.`,
      },
      ...users.map(([each]) => ({
        file: each,
        apply: (now: string | null) => (now === null ? undefined : retag(now)),
        refused: `A screen that used ${words} is gone, so it could not follow.`,
      })),
    ],
  };
}

/** The files whose screens put the component in, by how many times. */
export function usesOf(
  part: DesignPart,
  files: ReadonlyMap<string, { readonly text: string }>,
): ReadonlyArray<{ readonly file: string; readonly count: number }> {
  const tag = new RegExp(`<${INSTANCE_PREFIX}${part.name}(?=[\\s/>])`, "gu");
  return [...files].flatMap(([file, { text }]) => {
    const count = file === part.file ? 0 : (text.match(tag)?.length ?? 0);
    return count === 0 ? [] : [{ file, count }];
  });
}

/**
 * A text with every instance of a component as the plain elements it draws, its look kept: Detach,
 * everywhere at once. An instance inside another is reached once its holder is plain.
 */
export function detachedEverywhere(
  text: string,
  part: DesignPart,
  parts: ReadonlyMap<string, string>,
): string {
  let out = text;
  // Each round writes out the first instance left; a component's own content ends it.
  for (let round = 0; round < 500; round += 1) {
    const tree = readScreen(out);
    const instance = [...tree.nodes.values()].find(
      (node) => node.tag === `${INSTANCE_PREFIX}${part.name}`,
    );
    if (instance === undefined) return out;
    const plain = detachInstance(nodeSource(out, tree, instance.id), parts).trimStart();
    out = `${out.slice(0, instance.range[0])}${plain}${out.slice(instance.range[1])}`;
  }
  return out;
}

/** A component deleted: its file, and every instance written out as plain elements. One change. */
export function deletedComponent(
  part: DesignPart,
  files: ReadonlyMap<string, { readonly text: string }>,
): ReadonlyArray<FileChange> {
  const parts = new Map(
    [...files]
      .filter(([file]) => file.startsWith("parts/"))
      .map(([file, { text }]) => [file, text]),
  );
  const text = files.get(part.file)?.text;
  return [
    {
      file: part.file,
      apply: (now) => (now === text ? null : undefined),
      refused: `${partWords(part.name)} was changed meanwhile, so it was not deleted.`,
    },
    ...usesOf(part, files).map(({ file }) => ({
      file,
      apply: (now: string | null) =>
        now === null ? undefined : detachedEverywhere(now, part, parts),
      refused: `A screen that used ${partWords(part.name)} is gone, so it could not be written out.`,
    })),
    ...linkFollows(files, part.file, null),
  ];
}

/** A prop's name as its template writes it: `On sale` → `on-sale`. */
export const propName = (typed: string): string | null => {
  const name = slugOf(typed);
  return name === "" ? null : name;
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * A prop renamed: on its template, in every `{prop}` the component fills, and on every instance in
 * every file that sets it (`<x-card tone="clay">` → `<x-card colour="clay">`). One change.
 */
export function renamedProp(input: {
  readonly part: DesignPart;
  readonly from: string;
  readonly to: string;
  readonly files: ReadonlyMap<string, { readonly text: string }>;
}): ReadonlyArray<FileChange> | null {
  const { part, from } = input;
  const to = propName(input.to);
  if (to === null || to === from || part.props.some((prop) => prop.name === to)) return null;
  const attribute = (text: string) =>
    text.replace(new RegExp(`(\\s)${escapeRegExp(from)}(?=\\s*=|\\s|/?>)`, "giu"), `$1${to}`);
  const definition = (text: string) => {
    const start = /<template\b[^>]*>/iu.exec(text);
    if (start === null) return undefined;
    const end = start.index + start[0].length;
    const filled = new RegExp(`\\{${escapeRegExp(from)}\\}`, "giu");
    return (
      text.slice(0, start.index) + attribute(start[0]) + text.slice(end).replace(filled, `{${to}}`)
    );
  };
  const instanceTag = new RegExp(
    `<${INSTANCE_PREFIX}${escapeRegExp(part.name)}(?=[\\s/>])[^>]*>`,
    "giu",
  );
  const instances = (text: string) => text.replace(instanceTag, (tag) => attribute(tag));
  const changes: FileChange[] = [
    {
      file: part.file,
      apply: (text) => (text === null ? undefined : definition(text)),
      refused: `${partWords(part.name)} is gone, so its ${partWords(from)} was not renamed.`,
    },
  ];
  for (const [file, { text }] of input.files) {
    if (file === part.file || instances(text) === text) continue;
    changes.push({
      file,
      apply: (now) => (now === null ? undefined : instances(now)),
      refused: `A screen that used ${partWords(part.name)} is gone, so it could not follow.`,
    });
  }
  return changes;
}

/** Words a place for content is often named by, and the components that usually go there. */
const PLACE_WORDS: Readonly<Record<string, ReadonlyArray<string>>> = {
  actions: ["button", "link"],
  action: ["button", "link"],
  icon: ["icon"],
  media: ["image", "picture", "avatar"],
  avatar: ["avatar"],
  badge: ["badge", "tag"],
  footer: ["button", "link"],
};

/**
 * The components that fit a place an instance fills: what other instances of the same component
 * put there across the design, most often first, then components named like the place.
 */
export function slotSuggestions(input: {
  readonly part: DesignPart;
  readonly slot: string;
  readonly parts: ReadonlyArray<DesignPart>;
  readonly files: ReadonlyMap<string, { readonly text: string }>;
}): ReadonlyArray<DesignPart> {
  const { part, slot, parts } = input;
  const counts = new Map<string, number>();
  for (const [, { text }] of input.files) {
    const tree = readScreen(text);
    for (const node of tree.nodes.values()) {
      if (node.tag !== `${INSTANCE_PREFIX}${part.name}`) continue;
      for (const id of node.children) {
        const child = tree.nodes.get(id);
        if (child === undefined || (child.attributes.get("slot") ?? "") !== slot) continue;
        if (child.tag.startsWith(INSTANCE_PREFIX))
          counts.set(child.tag, (counts.get(child.tag) ?? 0) + 1);
      }
    }
  }
  const used = [...counts]
    .toSorted((a, b) => b[1] - a[1])
    .flatMap(([tag]) => parts.filter((each) => `${INSTANCE_PREFIX}${each.name}` === tag));
  const words = PLACE_WORDS[slot.toLowerCase()] ?? (slot === "" ? [] : [slot.toLowerCase()]);
  const named = parts.filter((each) => words.some((word) => each.name.includes(word)));
  return [...new Set([...used, ...named])].filter((each) => each.name !== part.name).slice(0, 3);
}

/**
 * Edits on a component's card while one variant is chosen: each style written for that variant
 * alone (`data-[variant=ghost]:`), the rest as they are. A template whose elements carry no
 * `data-<prop>` first gets one on its outermost element, so the state has somewhere to stand.
 */
export function editsForVariant(
  edits: ReadonlyArray<ScreenEdit>,
  tree: ScreenTree,
  partText: string,
  value: string,
): ReadonlyArray<ScreenEdit> {
  const prop = partVariants(partText, value)[0]?.prop;
  if (prop === undefined) return edits;
  const scoped = edits.map((edit): ScreenEdit =>
    edit.kind === "style" ? { ...edit, when: { prop, value } } : edit,
  );
  if (!scoped.some((edit) => edit.kind === "style")) return scoped;
  const attribute = `data-${prop}`;
  if ([...tree.nodes.values()].some((node) => node.attributes.has(attribute))) return scoped;
  const root = tree.nodes.get(tree.body)?.children[0];
  return root === undefined
    ? scoped
    : [{ kind: "attribute", nodes: [root], name: attribute, value: `{${prop}}` }, ...scoped];
}

/**
 * Where a component's card stands as its uses do: the page it was gone to from, else the first
 * page that uses it; that page's own classes (ground, ink, font) and theme, and the use's width.
 * Null where no page uses it.
 */
export function cardGroundOf(
  session: Pick<DesignSession, "files" | "tree" | "cameFrom">,
  file: string,
): {
  readonly classes: string;
  readonly theme: string | null;
  readonly width: number | null;
} | null {
  const name = file.replace(/^.*\//u, "").replace(/\.html?$/u, "");
  const from = session.cameFrom.get(file);
  const tag = new RegExp(`<${INSTANCE_PREFIX}${name}(?=[\\s/>])`, "u");
  const host =
    from?.selection.kind === "nodes"
      ? from.selection.screen
      : [...session.files.values()].find(
          (each) => designFileKind(each.file) === "screen" && tag.test(each.text),
        )?.file;
  const body = host === undefined ? undefined : session.tree(host);
  const own = body?.nodes.get(body.body);
  if (!own) return null;
  return {
    classes: own.attributes.get("class") ?? "",
    theme: own.attributes.get("data-theme") ?? null,
    width: from?.width ?? null,
  };
}
