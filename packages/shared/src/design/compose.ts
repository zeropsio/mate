/**
 * The page a screen's file draws: its theme, its parts put in and its files' addresses resolved.
 * The canvas, the picture an agent takes and every export use this one page, so they cannot differ.
 */
import { html, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { pageMotionScript } from "./motion.ts";

import type { NodeId } from "./model.ts";
import {
  expandInstance,
  fillDefaults,
  PART_NODE_ATTRIBUTE,
  partNameOf,
  partTextOf,
  partVariants,
} from "./parts.ts";
import { designFileKind, THEME_FILE } from "./format.ts";
import { GRID_ATTRIBUTE } from "./grids.ts";
import {
  CODE_SCRIPT_TYPE,
  codeFilesIn,
  codeKindOf,
  GRAIN_ATTRIBUTE,
  readCodeHead,
} from "./shaders/code.ts";
import { applyEffects, effectsHolder } from "./shaders/effects.ts";
import { paintRuntimeScript } from "./shaders/runtime.ts";
import { MASK_ATTRIBUTE } from "./naming.ts";
import { readTokens, themeAxes, themedValue } from "./tokens.ts";
import { looseThingOf } from "./loose.ts";
import { isElement, readScreenSourceAnew, standsWide } from "./tree.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type TextNode = DefaultTreeAdapterTypes.TextNode;

/** Where a node of the file stands in the page: `<button data-node="n12">`. */
export const NODE_ATTRIBUTE = "data-node";
/**
 * Which element of the design it is, by the id every Mate knows it by (`<button data-node-id="s:…">`):
 * the same element in every text, wherever it went. A name of its own: a page's own `data-id`, a
 * list's rows for its script, is no element's id here.
 */
export const ID_ATTRIBUTE = "data-node-id";
/** Set on an instance whose part uses itself, at the place the drawing stopped: names that part. */
export const PART_CYCLE_ATTRIBUTE = "data-part-cycle";

/** The design a design uses as its library, as compose reads it: its page files, and its address. */
export interface ComposeLibrary extends DesignPageFiles {
  /** A file of the library as the page can load it: its components' pictures are its own. */
  readonly assetUrl: (file: string) => string | null;
}

/**
 * What of a design a screen's page draws with, besides the screen: its theme, its components and
 * its shaders and scripts. Read from the design's files by `designPageFiles`, so a page is whole
 * wherever it is drawn: the canvas, Play, Compare, a picture, an export, an agent's page.
 */
export interface DesignPageFiles {
  readonly theme: string | null;
  /** `parts/button.html` → its text. */
  readonly parts: ReadonlyMap<string, string>;
  /** `shaders/aurora.glsl`, `scripts/bars.js` → its text: each the page names travels in it. */
  readonly code: ReadonlyMap<string, string>;
}

/** A design's page files from its text files, by name: `theme.css`, `parts/…`, `shaders/…`, `scripts/…`. */
export function designPageFiles(
  files: Iterable<readonly [file: string, text: string]>,
): DesignPageFiles {
  let theme: string | null = null;
  const parts = new Map<string, string>();
  const code = new Map<string, string>();
  for (const [file, text] of files) {
    if (file === THEME_FILE) theme = text;
    else if (designFileKind(file) === "part") parts.set(file, text);
    else if (codeKindOf(file) !== null) code.set(file, text);
  }
  return { theme, parts, code };
}

/** Where a page's Tailwind comes from: its own script, or an address it loads it from. */
export type ComposeTailwind = { readonly script: string } | { readonly url: string };

export interface ComposeInput {
  readonly text: string;
  /** Its theme, components and code: `designPageFiles` of the design. */
  readonly design: DesignPageFiles;
  /** Its library, whose components draw what its own parts lack and whose theme comes first. */
  readonly library?: ComposeLibrary | null;
  /** A file of the design as the page can load it; null leaves the reference as it stands. */
  readonly assetUrl: (file: string) => string | null;
  /**
   * Tailwind's browser build: the page's own script, or an address the page loads it from (a
   * folder's or a Mate's own file).
   */
  readonly tailwind: ComposeTailwind;
  /**
   * The page's rules as they were built once before (a design handed on): what its styles import
   * (its fonts, brought inside) and what Tailwind built. They stand in the page as they are: it
   * imports nothing and loads and runs no Tailwind. A class its own script adds later has no
   * rule then.
   */
  readonly built?: string | undefined;
  /** Marks each element with its node id, for the canvas; an export leaves them out. */
  readonly marked: boolean;
  /** Marked, each element of the page also with its design id, where the canvas knows them. */
  readonly ids?: ReadonlyMap<NodeId, string> | undefined;
  /**
   * What the page loads that its host read for it, written in as its bytes instead of its address:
   * a picture by its address (`data:`), asked of every place the page loads a picture from (an
   * img's src, a source's src in a picture or a video, a video's poster, an SVG image's href,
   * url() in its styles) and of nothing else; an imported style sheet by its address, its text
   * written where it was imported (inside its media query; one under a layer or a supports
   * condition is never asked). Only absolute http(s) addresses are asked; null leaves one as it
   * stands. None: every address as it stands.
   */
  readonly bytes?: {
    readonly picture: (address: string) => string | null;
    readonly sheet: (address: string) => string | null;
  };
  /** Put at the end of the body as its own script: the canvas's frame runtime. */
  readonly script?: string;
  /**
   * A canvas's page, which stands still once it has run in, until its host lets it move: its
   * timers, frames and clock held by a prelude before its first script (`pageMotion`). Play, a
   * shared page and an export move.
   */
  readonly held?: boolean;
  /** The theme of `theme.css` the page shows (`dark`); none shows the base. */
  readonly showTheme?: string | null;
  /** The value shown of each other axis the theme names (`{ brand: "kiln" }`); none: its base. */
  readonly showAxes?: Readonly<Record<string, string | null>>;
  /**
   * Its shaders move from the start, inside a frame too (Play). Otherwise a framed page shows
   * stills until its host lets it move, as the canvas does for the few largest on screen.
   */
  readonly moving?: boolean;
  /**
   * A component's card: the variant its own, editable drawing shows (`ghost`), the others beside
   * it; its default when none.
   */
  readonly showVariant?: string | null;
  /**
   * A component's card stands as a page it is used on stands it: that page's own classes (its
   * ground, ink, font), its theme, and the width the use stands at there; none: a plain card.
   */
  readonly cardGround?: {
    readonly classes: string;
    readonly theme: string | null;
    readonly width: number | null;
  } | null;
  /**
   * A loose thing's page keeps its own paper (its words would not be read on the ground it stands
   * on where it is seen); by default it is see-through, as an export is.
   */
  readonly paper?: boolean;
}

export interface ComposedScreen {
  /** The whole page, for a frame's `srcdoc` or a browser. */
  readonly document: string;
  /** The parts a page already open changes in place, without loading again. */
  readonly live: {
    /** The `@import`s of the theme and the file Tailwind cannot take (web fonts), for a plain `<style>`. */
    readonly imports: string;
    /** The text of the page's `<style type="text/tailwindcss">`. */
    readonly styles: string;
    readonly bodyAttributes: Readonly<Record<string, string>>;
    readonly body: string;
    /** The content of its `<meta name="viewport">`: its width, and its height where it names one. */
    readonly viewport: string;
  };
  /** Parts named by the screen that the design does not have. */
  readonly missingParts: ReadonlyArray<string>;
  /** Every instance on the screen with the part that drew its elements: a press on one selects the instance. */
  readonly drawnBy: ReadonlyMap<NodeId, string>;
}

/** On a loose thing's page's `<html>`: it stands on no ground of its own. */
export const LOOSE_ATTRIBUTE = "data-loose";

/** Where the canvas draws an instance's empty place for content: a spot to drop a component into. */
export const EMPTY_PLACE_ATTRIBUTE = "data-empty-place";

/** On a component's card, a variant drawn beside its own drawing, by its value: a press chooses it. */
export const CARD_VARIANT_ATTRIBUTE = "data-card-variant";

/** An element shown only while a switch variable is on: `data-show="var(--show-badge)"`. */
export const SHOW_ATTRIBUTE = "data-show";
/**
 * A text whose words follow a word variable: `data-words="var(--cta-label)"`. It reads the
 * variable's value in the theme it stands in; its own words in the file stand where the variable
 * is gone, and come back when it is let go.
 */
export const WORDS_ATTRIBUTE = "data-words";
/** The value chosen of each axis (`theme`, `brand`…); null: its base. */
type Chosen = Readonly<Record<string, string | null>>;

const SHOWN_BY = /^var\(\s*(--[\w-]+)\s*\)$/u;

/**
 * The spot itself, in the canvas's page only (an export draws nothing there): hidden, so it takes
 * no room, until the frame shows it where a component can be dropped (a drag under way, the
 * selected instance).
 */
const emptyPlace = (slot: string): Element => ({
  nodeName: "span",
  tagName: "span",
  attrs: [
    { name: EMPTY_PLACE_ATTRIBUTE, value: slot },
    { name: "hidden", value: "" },
  ],
  namespaceURI: html.NS.HTML,
  childNodes: [],
  parentNode: null,
});

/**
 * A component's card: its own content, then each other variant, side by side, inside the room the
 * canvas gives it around the component's width (`COMPONENT_CARD_PAD`, 40 px: `p-10`).
 */
const COMPONENT_CARD_CLASS = "flex flex-wrap items-start gap-10 p-10";
/** What of a page's own classes a card does not wear: the page's room and flow, not its look. */
const PAGE_ROOM =
  /^(?:[a-z0-9-]+:)*-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|w|min-w|max-w|h|min-h|max-h|flex|grid|grid-cols|items|justify|content|place-items|place-content)(?:-|$)/u;
const cardClasses = (classes: string) =>
  classes
    .split(/\s+/u)
    .filter((each) => each !== "" && !PAGE_ROOM.test(each))
    .join(" ");

const TAILWIND_IMPORT = /@import\s+(?:url\(\s*)?["']tailwindcss(?:\/[^"']*)?["']/;
/** Tailwind's own import with nothing beside it: what the browser's Tailwind writes for itself. */
const PLAIN_TAILWIND_IMPORT = /@import\s+["']tailwindcss["']\s*;/gu;
/** An `@import` statement, quoted or `url(…)`, with its media and layers. */
const CSS_IMPORT = /@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;/g;
const DARK_VARIANT = /@custom-variant\s+dark\b/;
/** A theme variable namespace's reset: `--color-*: initial;`, `--*: initial;`. */
export const NAMESPACE_RESET = /--[a-z0-9-]*\*\s*:\s*initial\s*;?/giu;

export const composeScreen = (input: ComposeInput): ComposedScreen => {
  // Its own reading: what the page draws is written into the parsed document.
  const source = readScreenSourceAnew(input.text);
  // A layout grid is the drawing hand's: no page drawn, played or handed on carries it.
  for (const element of source.elements.values()) {
    element.attrs = element.attrs.filter((attribute) => attribute.name !== GRID_ATTRIBUTE);
  }
  const idOf = new Map<Element, NodeId>();
  for (const [id, element] of source.elements) idOf.set(element, id);
  // Each element's effects are filters the page holds at its end; the element's filter points there.
  const effectFilters: string[] = [];
  const fileRoot = source.elements.get(source.tree.body);
  // A component's file draws as its card: what its template holds, then its other variants.
  const component = fileRoot?.tagName === "template" ? fileRoot : null;
  const documentHtml = source.document.childNodes.find(isElement);
  const bodyElement: Element | undefined = component
    ? {
        nodeName: "body",
        tagName: "body",
        attrs: [
          {
            name: "class",
            value: [COMPONENT_CARD_CLASS, cardClasses(input.cardGround?.classes ?? "")]
              .join(" ")
              .trim(),
          },
          ...(input.cardGround?.theme == null
            ? []
            : [{ name: "data-theme", value: input.cardGround.theme }]),
        ],
        namespaceURI: component.namespaceURI,
        childNodes: [],
        parentNode: documentHtml ?? null,
      }
    : fileRoot;
  const resolve = resolver(input.assetUrl);
  const picture = asBytes(resolve, input.bytes);
  const library = input.library ?? null;
  // A prop set to a variable takes its value in the theme it stands in: the page's, or the one an
  // element around it sets (data-theme). The library's variables come first, the design's own win.
  const tokens = new Map(
    [
      ...readTokens(library?.theme ?? "").tokens,
      ...readTokens(input.design.theme ?? "").tokens,
    ].map((token) => [token.name, token]),
  );
  // Each axis the themes name (`theme` for light and dark, `brand`…): an element's data-<axis>
  // chooses its value for what stands inside it.
  const axes = themeAxes([
    ...new Set([...tokens.values()].flatMap((token) => Object.keys(token.themes))),
  ]).map((each) => each.axis);
  const variableIn = (chosen: Chosen) => (name: string) => {
    const token = tokens.get(name);
    if (token === undefined) return null;
    return themedValue(token, chosen) || null;
  };
  const chosenAt = (element: Element, around: Chosen): Chosen => {
    let out: Record<string, string | null> | null = null;
    for (const axis of axes) {
      const own = attributeOf(element, `data-${axis}`);
      if (own !== null && own !== around[axis]) (out ??= { ...around })[axis] = own;
    }
    return out ?? around;
  };
  const resolveInLibrary = library === null ? resolve : resolver(library.assetUrl);
  const pictureInLibrary = asBytes(resolveInLibrary, input.bytes);

  // What the page shows before any element chooses: the canvas's theme and its other axes.
  const shown: Chosen = { ...input.showAxes, theme: input.showTheme ?? null };
  const missing = new Set<string>();
  const drawnBy = new Map<NodeId, string>();

  interface Context {
    /** Inside a part's drawing, every element answers for the screen's instance. */
    readonly owner: NodeId | null;
    readonly parts: ReadonlyArray<string>;
    /** Inside a library's component, its components and its pictures are the library's. */
    readonly within: "own" | "library";
    /** The value of each axis it stands in: the page's, else the nearest data-<axis> around it. */
    readonly theme: Chosen;
  }
  const slottedIn = new Map<ChildNode, Context>();

  // Everything a component draws answers for its instance, but the instance is one element: its id
  // stands on the first one drawn, the outermost, so an id names one element of the page.
  const named = new Set<NodeId>();
  const mark = (element: Element, id: NodeId | null) => {
    if (!input.marked || id === null) return;
    element.attrs.push({ name: NODE_ATTRIBUTE, value: id });
    const own = input.ids?.get(id);
    if (own === undefined || named.has(id)) return;
    named.add(id);
    element.attrs.push({ name: ID_ATTRIBUTE, value: own });
  };

  const draw = (parent: ParentNode, context: Context) => {
    const next: ChildNode[] = [];
    for (const child of parent.childNodes) {
      const own = slottedIn.get(child) ?? context;
      if (!isElement(child)) {
        next.push(child);
        continue;
      }
      resolveElement(
        child,
        own.within === "library" ? resolveInLibrary : resolve,
        own.within === "library" ? pictureInLibrary : picture,
      );
      applyEffects(child, effectFilters);
      const id = own.owner ?? idOf.get(child) ?? null;
      const theme = chosenAt(child, own.theme);
      // Shown while a switch variable is on (`data-show="var(--show-badge)"`): off in the theme it
      // stands in, it is drawn hidden, as Hide would write it.
      const shownBy = SHOWN_BY.exec(attributeOf(child, SHOW_ATTRIBUTE)?.trim() ?? "");
      if (shownBy !== null && variableIn(theme)(shownBy[1]!)?.trim() === "0") {
        if (attributeOf(child, "hidden") == null) child.attrs.push({ name: "hidden", value: "" });
      }
      // Its words follow a word variable (`data-words`): the value in the theme it stands in,
      // without the quotes that are the variable's CSS.
      const wordsBy = SHOWN_BY.exec(attributeOf(child, WORDS_ATTRIBUTE)?.trim() ?? "");
      const followed = wordsBy === null ? null : variableIn(theme)(wordsBy[1]!);
      if (followed != null) {
        child.childNodes = [
          {
            nodeName: "#text",
            value: followed.trim().replace(/^(["'])(.*)\1$/s, "$2"),
            parentNode: child,
          } as DefaultTreeAdapterTypes.TextNode,
        ];
      }
      const name = partNameOf(child.tagName);
      const found =
        name === null
          ? undefined
          : partTextOf(name, input.design.parts, library?.parts ?? null, own.within);
      const partText = found?.text;
      if (name !== null && partText === undefined) missing.add(name);
      if (name === null || partText === undefined) {
        mark(child, id);
        draw(child, { ...own, theme });
        next.push(child);
        continue;
      }
      if (own.parts.includes(name)) {
        child.attrs.push({ name: PART_CYCLE_ATTRIBUTE, value: name });
        child.childNodes = [];
        mark(child, id);
        next.push(child);
        continue;
      }
      if (own.owner === null && id !== null) drawnBy.set(id, name);
      const expansion = expandInstance(child, partText, {
        variable: variableIn(theme),
        theme: input.design.theme,
        // A component inside a component answers for the outer one: its own nodes are not marked.
        ...(input.marked ? { emptyPlace, partNodes: own.owner === null } : {}),
      });
      for (const node of expansion.slotted) slottedIn.set(node, own);
      // A component inside a component is one element of the outer one's file: what it draws
      // answers by that element's node there, so a press on it names it, not what holds it.
      const inOuter = child.attrs.find((a) => a.name === PART_NODE_ATTRIBUTE)?.value;
      if (inOuter !== undefined) {
        for (const node of expansion.nodes) {
          if (isElement(node)) node.attrs.push({ name: PART_NODE_ATTRIBUTE, value: inOuter });
        }
      }
      const holder: DefaultTreeAdapterTypes.DocumentFragment = {
        nodeName: "#document-fragment",
        childNodes: [...expansion.nodes],
      };
      draw(holder, { owner: id, parts: [...own.parts, name], within: found!.from, theme });
      for (const node of holder.childNodes) {
        node.parentNode = parent;
        next.push(node);
      }
    }
    parent.childNodes = next;
  };

  if (component && bodyElement) {
    const content = (component as DefaultTreeAdapterTypes.Template).content;
    const varying = partVariants(input.text)[0]?.prop ?? null;
    const chosenVariant = input.showVariant ?? null;
    fillDefaults(
      content,
      input.text,
      varying === null || chosenVariant === null ? null : { prop: varying, value: chosenVariant },
    );
    // A wide component (a bar, a section) stands the card's width, each variant on a row of its own.
    const drawn = source.tree.nodes.get(source.tree.nodes.get(source.tree.body)?.children[0] ?? "");
    const width = input.cardGround?.width ?? null;
    // As wide as the use it was gone to from stands: a card that fills its column is drawn so.
    const across =
      drawn !== undefined && standsWide(drawn)
        ? [{ name: "class", value: "w-full" }]
        : width === null
          ? []
          : [{ name: "style", value: `width: ${String(Math.round(width))}px` }];
    const own: Element = {
      nodeName: "div",
      tagName: "div",
      attrs: [...across],
      namespaceURI: component.namespaceURI,
      childNodes: content.childNodes,
      parentNode: bodyElement,
    };
    for (const child of own.childNodes) child.parentNode = own;
    // The other variants are drawn as instances would be, unmarked: a press on one picks nothing.
    const variants = partVariants(input.text, chosenVariant).map((variant): Element => {
      const instance: Element = {
        nodeName: "x-variant",
        tagName: "x-variant",
        attrs: [{ name: variant.prop, value: variant.value }],
        namespaceURI: component.namespaceURI,
        childNodes: [],
        parentNode: null,
      };
      const holder: Element = {
        ...instance,
        nodeName: "div",
        tagName: "div",
        // On the canvas a press on it chooses it: the card then draws it as its own.
        attrs: [
          ...across,
          ...(input.marked ? [{ name: CARD_VARIANT_ATTRIBUTE, value: variant.value }] : []),
        ],
        parentNode: bodyElement,
      };
      holder.childNodes = [...expandInstance(instance, input.text).nodes];
      for (const child of holder.childNodes) child.parentNode = holder;
      return holder;
    });
    bodyElement.childNodes = [own, ...variants];
    // The card itself answers for the template: its props are the body's.
    mark(bodyElement, source.tree.body);
    draw(bodyElement, {
      owner: null,
      parts: [],
      within: "own",
      theme: chosenAt(bodyElement, shown),
    });
  } else if (bodyElement) {
    resolveElement(bodyElement, resolve, picture);
    mark(bodyElement, source.tree.body);
    draw(bodyElement, {
      owner: null,
      parts: [],
      within: "own",
      theme: chosenAt(bodyElement, shown),
    });
  }

  // The file's own head: its styles join the theme's, its scripts and stylesheets stay.
  const ownStyles: string[] = [];
  const headKept: string[] = [];
  const html =
    component !== null
      ? (documentHtml ?? null)
      : bodyElement?.parentNode && isElement(bodyElement.parentNode)
        ? bodyElement.parentNode
        : null;
  const head = html?.childNodes.find(
    (node): node is Element => isElement(node) && node.tagName === "head",
  );
  for (const child of head?.childNodes ?? []) {
    if (!isElement(child)) continue;
    if (child.tagName === "style") {
      ownStyles.push(child.childNodes.map((node) => (node as TextNode).value ?? "").join(""));
    } else if (child.tagName === "script" || child.tagName === "link") {
      resolveElement(child, resolve, picture);
      headKept.push(serializeElement(child));
    }
  }

  // Tailwind's browser build fails the whole compile on an `@import` it cannot resolve itself
  // (`@import url(fonts…)`): those go in a plain style before it.
  const imports: string[] = [];
  const takeImports = (css: string) =>
    css.replace(CSS_IMPORT, (statement: string) => {
      if (TAILWIND_IMPORT.test(statement)) return statement;
      imports.push(statement.trim());
      return "";
    });
  // A drawing's own style, a shader or a script names the theme's variables itself
  // (`fill: var(--color-brand)`): every one is written out, not only those a class uses.
  const drawn = bodyElement ? serialize(bodyElement) : "";
  const codeFiles = codeFilesIn(drawn);
  const asWritten = (css: string) =>
    css.replace(/@theme((?:\s+(?:inline|default))*)\s*\{/g, "@theme static$1 {");
  // Under a library the design's own resets (`--color-*: initial`, which every style starts with)
  // would wipe the library's variables: the library's theme sets the baseline then.
  const ownTheme = takeImports(input.design.theme ?? "");
  const theme = asWritten(library === null ? ownTheme : ownTheme.replace(NAMESPACE_RESET, ""));
  // The library's variables come first, so the design's own value of the same one wins; Tailwind
  // and the dark variant are said once, for both.
  const libraryTheme = asWritten(takeImports(library?.theme ?? ""));
  const both = `${libraryTheme}\n${theme}`;
  const written = [
    TAILWIND_IMPORT.test(both) ? null : '@import "tailwindcss";',
    resolveCss(rulesBelowClasses(libraryTheme), pictureInLibrary).trim() || null,
    resolveCss(rulesBelowClasses(theme), picture).trim() || null,
    DARK_VARIANT.test(both)
      ? null
      : '@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));',
    ...ownStyles.map((css) => resolveCss(takeImports(css), picture).trim() || null),
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
  // The browser's Tailwind imports itself into styles that import nothing. A written
  // `@import "tailwindcss"` would also be fetched as a file named `tailwindcss` that is not
  // there: the browser's preload scanner reads a style's imports whatever its type.
  const unimported = written.replace(PLAIN_TAILWIND_IMPORT, "");
  const styles = unimported.includes("@import") ? written : unimported.trim();
  // A sheet the host read stands where it was imported; the imports left come first, as CSS wants.
  const sheets = imports.map((statement) => sheetWritten(statement, input.bytes));
  const plainStyles = [
    ...imports.flatMap((statement, at) =>
      sheets[at] === null ? [resolveCss(statement, resolve)] : [],
    ),
    ...sheets.filter((sheet): sheet is string => sheet !== null),
  ].join("\n");

  // A thing lying loose on the canvas (`looseThingOf`) stands on no paper of its own: its page is
  // see-through, the html's ground too (`data-loose`), in a frame, a picture and an export alike;
  // but for words their viewer would not read on the ground there, which keep it (`paper`).
  const loose = component === null && looseThingOf(source.tree, input.design.theme) !== null;
  const bare = loose && input.paper !== true;
  const bodyAttrs = (bodyElement?.attrs ?? []).map((attribute) =>
    bare && attribute.name === "style"
      ? { ...attribute, value: `${attribute.value.replace(/;?\s*$/u, ";")}background:transparent` }
      : attribute,
  );
  if (bare && !bodyAttrs.some((attribute) => attribute.name === "style"))
    bodyAttrs.push({ name: "style", value: "background:transparent" });
  const bodyAttributes: Record<string, string> = {};
  for (const attribute of bodyAttrs) bodyAttributes[attribute.name] = attribute.value;
  // Code the page names rides at the body's end, so a page changed in place gets its new text too.
  const code = codeFiles
    .map((file) => {
      const text = input.design.code.get(file) ?? library?.code.get(file);
      if (text === undefined) return "";
      const inputs = readCodeHead(file, text).inputs.map(({ name, kind, fallback, choices }) => ({
        name,
        kind,
        fallback,
        choices,
      }));
      return `<script type="${CODE_SCRIPT_TYPE}" data-file="${escapeAttribute(file)}" data-inputs="${escapeAttribute(JSON.stringify(inputs))}">${text.replace(/<\/script/gi, "<\\/script")}</script>`;
    })
    .join("");
  const body = drawn + effectsHolder(effectFilters) + code;
  // The canvas's pages always carry the paint runtime: a shader may be added to one already open.
  const painted =
    input.marked ||
    codeFiles.length > 0 ||
    effectFilters.length > 0 ||
    drawn.includes(`${GRAIN_ATTRIBUTE}=`) ||
    drawn.includes(`${MASK_ATTRIBUTE}=`);

  // The page's own choice of each axis gives way to the one it is shown in.
  const shownAxes = new Set(["theme", ...Object.keys(input.showAxes ?? {})]);
  const htmlAttributes = (html?.attrs ?? []).filter(
    (attribute) => !(attribute.name.startsWith("data-") && shownAxes.has(attribute.name.slice(5))),
  );
  if (input.showTheme) htmlAttributes.push({ name: "data-theme", value: input.showTheme });
  if (bare) htmlAttributes.push({ name: LOOSE_ATTRIBUTE, value: "" });
  for (const [axis, value] of Object.entries(input.showAxes ?? {})) {
    if (value) htmlAttributes.push({ name: `data-${axis}`, value });
  }
  const head_ = source.tree.head;
  const viewport = `width=${head_.width}${head_.height === null ? "" : `, height=${head_.height}`}`;

  const document = [
    "<!doctype html>",
    `<html${attributesText(htmlAttributes)}>`,
    "<head>",
    '<meta charset="utf-8">',
    ...(input.held === true ? [`<script>${pageMotionScript()}</script>`] : []),
    `<meta name="viewport" content="${escapeAttribute(viewport)}">`,
    `<title>${escapeText(head_.title)}</title>`,
    ...(input.built === undefined
      ? [
          "url" in input.tailwind
            ? `<script src="${escapeAttribute(input.tailwind.url)}"></script>`
            : `<script>${input.tailwind.script.replace(/<\/script/gi, "<\\/script")}</script>`,
        ]
      : []),
    // The canvas's frame knows the page's imports, and the sheets written in their place, by
    // this mark alone (`frame/runtime.ts`), never by where the style stands or how it begins.
    ...(plainStyles === "" || input.built !== undefined
      ? []
      : [
          `<style${input.marked ? " data-mate-imports" : ""}>${plainStyles.replace(/<\/style/gi, "<\\/style")}</style>`,
        ]),
    input.built === undefined
      ? `<style type="text/tailwindcss">${styles.replace(/<\/style/gi, "<\\/style")}</style>`
      : `<style>${input.built.replace(/<\/style/gi, "<\\/style")}</style>`,
    ...headKept,
    "</head>",
    `<body${attributesText(bodyAttrs)}>${body}${
      painted
        ? `<script>${paintRuntimeScript(input.moving === true).replace(/<\/script/gi, "<\\/script")}</script>`
        : ""
    }${
      input.script === undefined
        ? ""
        : `<script>${input.script.replace(/<\/script/gi, "<\\/script")}</script>`
    }</body>`,
    "</html>",
  ].join("\n");

  return {
    document,
    live: { imports: plainStyles, styles, bodyAttributes, body, viewport },
    missingParts: [...missing],
    drawnBy,
  };
};

const attributeOf = (element: Element, name: string): string | null =>
  element.attrs.find((attribute) => attribute.name === name)?.value ?? null;

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const attributesText = (attributes: Element["attrs"]) =>
  attributes
    .map((attribute) => {
      const name = attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name;
      return ` ${name}="${escapeAttribute(attribute.value)}"`;
    })
    .join("");

const serializeElement = (element: Element) => {
  const holder: DefaultTreeAdapterTypes.DocumentFragment = {
    nodeName: "#document-fragment",
    childNodes: [element],
  };
  return serialize(holder);
};

/**
 * A reference of the file to a file of the design, as the page can load it. Addresses with a scheme,
 * absolute paths and in-page anchors are left as they stand.
 */
const resolver =
  (assetUrl: (file: string) => string | null) =>
  (reference: string): string => {
    const trimmed = reference.trim();
    if (trimmed === "" || /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(trimmed)) return reference;
    const cut = trimmed.search(/[?#]/);
    const path = cut < 0 ? trimmed : trimmed.slice(0, cut);
    const rest = cut < 0 ? "" : trimmed.slice(cut);
    const parts: string[] = [];
    let file: string;
    try {
      file = decodeURI(path);
    } catch {
      file = path;
    }
    for (const segment of file.split("/")) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") parts.pop();
      else parts.push(segment);
    }
    const url = parts.length === 0 ? null : assetUrl(parts.join("/"));
    if (url === null) return reference;
    // A fragment names a place in the file (`icons.svg#star`); a query means nothing to a design file.
    return rest.startsWith("#") ? `${url}${rest}` : url;
  };

const URL_ATTRIBUTES = new Set(["src", "poster"]);
const HREF_ELEMENTS = new Set(["image", "use", "link", "feimage"]);

/**
 * `resolve`s each address an element names; `picture` those it loads as a picture (`picturePlace`),
 * and the url()s of its styles.
 */
const resolveElement = (
  element: Element,
  resolve: (reference: string) => string,
  picture: (reference: string) => string = resolve,
) => {
  for (const attribute of element.attrs) {
    const name = attribute.name;
    const way = picturePlace(element, name) ? picture : resolve;
    if (URL_ATTRIBUTES.has(name)) attribute.value = way(attribute.value);
    else if (name === "srcset") attribute.value = resolveSrcset(attribute.value, resolve);
    else if (name === "href" && HREF_ELEMENTS.has(element.tagName.toLowerCase())) {
      attribute.value = way(attribute.value);
    } else if (name === "style") attribute.value = resolveCss(attribute.value, picture);
    else if (name === "class") attribute.value = resolveClassUrls(attribute.value, resolve);
  }
  if (element.tagName === "style") {
    for (const child of element.childNodes) {
      if (child.nodeName === "#text")
        (child as TextNode).value = resolveCss((child as TextNode).value, picture);
    }
  }
};

/**
 * Whether an element loads what its attribute names as a picture: an img's src, a source's src in
 * a picture or a video, a video's poster, an SVG image's href. A link, a script or a frame never.
 */
const picturePlace = (element: Element, attribute: string): boolean => {
  const tag = element.tagName.toLowerCase();
  const parent =
    element.parentNode !== null && isElement(element.parentNode)
      ? element.parentNode.tagName.toLowerCase()
      : null;
  if (attribute === "src")
    return tag === "img" || (tag === "source" && (parent === "picture" || parent === "video"));
  if (attribute === "poster") return tag === "video";
  if (attribute === "href") return tag === "image";
  return false;
};

/** A reference resolved, then written in as bytes where the host read them (`ComposeInput.bytes`). */
const asBytes =
  (resolve: (reference: string) => string, bytes: ComposeInput["bytes"]) =>
  (reference: string): string => {
    const address = resolve(reference);
    if (bytes === undefined || !/^https?:\/\//iu.test(address.trim())) return address;
    return bytes.picture(address.trim()) ?? address;
  };

/**
 * An `@import` written as the sheet's text the host read for it, inside its media query; null to
 * keep the import: none read, or one under a layer or a supports condition, which stays the
 * browser's to apply.
 */
const sheetWritten = (statement: string, bytes: ComposeInput["bytes"]): string | null => {
  if (bytes === undefined) return null;
  const found =
    /^@import\s+(?:url\(\s*(['"]?)([^'")]+?)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);?$/iu.exec(
      statement.trim(),
    );
  const address = (found?.[2] ?? found?.[4] ?? "").trim();
  const condition = (found?.[5] ?? "").trim();
  if (!/^https?:\/\//iu.test(address) || /^layer\b|\bsupports\s*\(/iu.test(condition)) return null;
  const css = bytes.sheet(address);
  if (css === null) return null;
  if (condition === "") return css;
  return `@media ${condition} {\n${css}\n}`;
};

const resolveSrcset = (value: string, resolve: (reference: string) => string) =>
  value
    .split(",")
    .map((candidate) => {
      const match = /^(\s*)(\S+)(.*)$/s.exec(candidate);
      return match ? `${match[1]}${resolve(match[2]!)}${match[3]}` : candidate;
    })
    .join(",");

/** What brought content (a page read, a Figma file, pasted HTML) is marked with: its own look. */
export const BROUGHT_ATTRIBUTE = "data-brought";

/** Top-level statements a theme keeps as they are: Tailwind's own, and what CSS keeps unlayered. */
const KEPT_STATEMENT =
  /^@(theme|import|custom-variant|variant|utility|plugin|source|config|font-face|keyframes|property|charset|namespace)\b/u;
/** A rule the page's root may answer: `html`, `:root`, or an axis's value alone (`[data-theme="dark"]`). */
const ROOT_RULE =
  /^(?:(?:html|:root)\b[^{]*|(?:\[data-[^\]]+\])+(?:\s*,\s*(?:\[data-[^\]]+\])+)*\s*)\{/u;
/** A block of variables only (`[data-theme="dark"] { --color-ink: … }`): no element's look. */
const VARIABLES_ONLY = /^[^{]*\{\s*(?:--[\w-]+\s*:[^;{}]*;?\s*)*\}$/u;

/**
 * A theme's own CSS rules (`h1 { … }`, `a { color: … }`, `body { padding: … }`) beneath the
 * classes and away from brought content: in Tailwind's base layer, so an element's own class
 * wins as Tailwind means it to, and scoped short of any element marked as brought, so a page
 * read from the web or a Figma file looks the same in every design. Its variables, faces and
 * Tailwind's own statements stay as they are.
 */
export function rulesBelowClasses(css: string): string {
  const kept: string[] = [];
  const roots: string[] = [];
  const rules: string[] = [];
  let depth = 0;
  let start = 0;
  let quote: string | null = null;
  for (let at = 0; at < css.length; at++) {
    const char = css[at]!;
    if (quote) {
      if (char === "\\") at++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "/" && css[at + 1] === "*") {
      const end = css.indexOf("*/", at + 2);
      at = end === -1 ? css.length : end + 1;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "{") depth++;
    else if (char === "}" || (char === ";" && depth === 0)) {
      if (char === "}") depth--;
      if (depth !== 0) continue;
      const statement = css.slice(start, at + 1).trim();
      start = at + 1;
      if (!statement) continue;
      if (KEPT_STATEMENT.test(statement) || VARIABLES_ONLY.test(statement)) kept.push(statement);
      // A rule for the page's root stands outside the scope, whose bare selectors match only
      // below its root; the root holds brought content, which says its own inherited look. So
      // does a theme's block for a value of an axis (`[data-theme="dark"] { color-scheme: dark; … }`):
      // the page is shown in a theme by its root's own attribute.
      else if (ROOT_RULE.test(statement)) roots.push(statement);
      else rules.push(statement.replace(/^@layer\s+base\s*\{([\s\S]*)\}$/u, "$1"));
    }
  }
  const rest = css.slice(start).trim();
  if (rest) kept.push(rest);
  if (rules.length === 0 && roots.length === 0) return kept.join("\n");
  const scoped =
    rules.length > 0
      ? `@scope (:root) to ([${BROUGHT_ATTRIBUTE}]) {\n${rules.join("\n")}\n}\n`
      : "";
  return `${kept.join("\n")}\n@layer base {\n${roots.map((rule) => `${rule}\n`).join("")}${scoped}}`;
}

/**
 * A picture an arbitrary class names (`bg-[url(assets/hero.png)]`), as the page can load it. In a
 * class Tailwind reads `_` as a space, so the address's own underscores (a signature's) are escaped.
 */
const resolveClassUrls = (classes: string, resolve: (reference: string) => string) =>
  classes.replace(
    /(?<![a-zA-Z0-9-])url\((["']?)([^"')\]\s]*)\1\)/g,
    (whole, quote: string, reference: string) => {
      const resolved = resolve(reference);
      return resolved === reference
        ? whole
        : `url(${quote}${resolved.replaceAll("_", "\\_")}${quote})`;
    },
  );

const resolveCss = (css: string, resolve: (reference: string) => string) =>
  css.replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/g, (whole, quote: string, reference: string) => {
    const resolved = resolve(reference);
    return resolved === reference ? whole : `url(${quote || '"'}${resolved}${quote || '"'})`;
  });
