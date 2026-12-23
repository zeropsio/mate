/**
 * The page a screen's file draws: its theme, its parts put in and its files' addresses resolved.
 * The canvas, the picture an agent takes and every export use this one page, so they cannot differ.
 */
import { serialize, type DefaultTreeAdapterTypes } from "parse5";

import type { NodeId } from "./model.ts";
import { expandInstance, fillDefaults, partFileOf, partNameOf, partVariants } from "./parts.ts";
import { isElement, readScreenSource } from "./tree.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type TextNode = DefaultTreeAdapterTypes.TextNode;

/** Where a node of the file stands in the page: `<button data-node="n12">`. */
export const NODE_ATTRIBUTE = "data-node";
/** Set on an instance whose part uses itself, at the place the drawing stopped: names that part. */
export const PART_CYCLE_ATTRIBUTE = "data-part-cycle";

export interface ComposeInput {
  readonly text: string;
  readonly theme: string | null;
  /** `parts/button.html` → its text. */
  readonly parts: ReadonlyMap<string, string>;
  /** A file of the design as the page can load it; null leaves the reference as it stands. */
  readonly assetUrl: (file: string) => string | null;
  /** Where the page loads Tailwind's browser build from. */
  readonly tailwindUrl: string;
  /** Marks each element with its node id, for the canvas; an export leaves them out. */
  readonly marked: boolean;
  /** Put at the end of the body as its own script: the canvas's frame runtime. */
  readonly script?: string;
  /** The theme of `theme.css` the page shows (`dark`); none shows the base. */
  readonly showTheme?: string | null;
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
  };
  /** Parts named by the screen that the design does not have. */
  readonly missingParts: ReadonlyArray<string>;
  /** Every instance on the screen with the part that drew its elements: a press on one selects the instance. */
  readonly drawnBy: ReadonlyMap<NodeId, string>;
}

/** A component's card: its own content, then each other variant, side by side. */
const COMPONENT_CARD_CLASS = "flex flex-wrap items-start gap-10 p-10";

const TAILWIND_IMPORT = /@import\s+(?:url\(\s*)?["']tailwindcss(?:\/[^"']*)?["']/;
/** An `@import` statement, quoted or `url(…)`, with its media and layers. */
const CSS_IMPORT = /@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;/g;
const DARK_VARIANT = /@custom-variant\s+dark\b/;

export const composeScreen = (input: ComposeInput): ComposedScreen => {
  const source = readScreenSource(input.text);
  const idOf = new Map<Element, NodeId>();
  for (const [id, element] of source.elements) idOf.set(element, id);
  const fileRoot = source.elements.get(source.tree.body);
  // A component's file draws as its card: what its template holds, then its other variants.
  const component = fileRoot?.tagName === "template" ? fileRoot : null;
  const documentHtml = source.document.childNodes.find(isElement);
  const bodyElement: Element | undefined = component
    ? {
        nodeName: "body",
        tagName: "body",
        attrs: [{ name: "class", value: COMPONENT_CARD_CLASS }],
        namespaceURI: component.namespaceURI,
        childNodes: [],
        parentNode: documentHtml ?? null,
      }
    : fileRoot;
  const resolve = resolver(input.assetUrl);

  const missing = new Set<string>();
  const drawnBy = new Map<NodeId, string>();

  interface Context {
    /** Inside a part's drawing, every element answers for the screen's instance. */
    readonly owner: NodeId | null;
    readonly parts: ReadonlyArray<string>;
  }
  const slottedIn = new Map<ChildNode, Context>();

  const mark = (element: Element, id: NodeId | null) => {
    if (input.marked && id !== null) element.attrs.push({ name: NODE_ATTRIBUTE, value: id });
  };

  const draw = (parent: ParentNode, context: Context) => {
    const next: ChildNode[] = [];
    for (const child of parent.childNodes) {
      const own = slottedIn.get(child) ?? context;
      if (!isElement(child)) {
        next.push(child);
        continue;
      }
      resolveElement(child, resolve);
      const id = own.owner ?? idOf.get(child) ?? null;
      const name = partNameOf(child.tagName);
      const partText = name === null ? undefined : input.parts.get(partFileOf(name));
      if (name !== null && partText === undefined) missing.add(name);
      if (name === null || partText === undefined) {
        mark(child, id);
        draw(child, own);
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
      const expansion = expandInstance(child, partText);
      for (const node of expansion.slotted) slottedIn.set(node, own);
      const holder: DefaultTreeAdapterTypes.DocumentFragment = {
        nodeName: "#document-fragment",
        childNodes: [...expansion.nodes],
      };
      draw(holder, { owner: id, parts: [...own.parts, name] });
      for (const node of holder.childNodes) {
        node.parentNode = parent;
        next.push(node);
      }
    }
    parent.childNodes = next;
  };

  if (component && bodyElement) {
    const content = (component as DefaultTreeAdapterTypes.Template).content;
    fillDefaults(content, input.text);
    const own: Element = {
      nodeName: "div",
      tagName: "div",
      attrs: [],
      namespaceURI: component.namespaceURI,
      childNodes: content.childNodes,
      parentNode: bodyElement,
    };
    for (const child of own.childNodes) child.parentNode = own;
    // The other variants are drawn as instances would be, unmarked: a press on one picks nothing.
    const variants = partVariants(input.text).map((variant): Element => {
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
        attrs: [],
        parentNode: bodyElement,
      };
      holder.childNodes = [...expandInstance(instance, input.text).nodes];
      for (const child of holder.childNodes) child.parentNode = holder;
      return holder;
    });
    bodyElement.childNodes = [own, ...variants];
    // The card itself answers for the template: its props are the body's.
    mark(bodyElement, source.tree.body);
    draw(bodyElement, { owner: null, parts: [] });
  } else if (bodyElement) {
    resolveElement(bodyElement, resolve);
    mark(bodyElement, source.tree.body);
    draw(bodyElement, { owner: null, parts: [] });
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
      resolveElement(child, resolve);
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
  const theme = takeImports(input.theme ?? "");
  const styles = [
    TAILWIND_IMPORT.test(theme) ? null : '@import "tailwindcss";',
    resolveCss(theme, resolve).trim() || null,
    DARK_VARIANT.test(theme)
      ? null
      : '@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));',
    ...ownStyles.map((css) => resolveCss(takeImports(css), resolve).trim() || null),
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
  const plainStyles = imports.map((statement) => resolveCss(statement, resolve)).join("\n");

  const bodyAttributes: Record<string, string> = {};
  for (const attribute of bodyElement?.attrs ?? [])
    bodyAttributes[attribute.name] = attribute.value;
  const body = bodyElement ? serialize(bodyElement) : "";

  const htmlAttributes = (html?.attrs ?? []).filter((attribute) => attribute.name !== "data-theme");
  if (input.showTheme) htmlAttributes.push({ name: "data-theme", value: input.showTheme });
  const head_ = source.tree.head;
  const viewport = `width=${head_.width}${head_.height === null ? "" : `, height=${head_.height}`}`;

  const document = [
    "<!doctype html>",
    `<html${attributesText(htmlAttributes)}>`,
    "<head>",
    '<meta charset="utf-8">',
    `<meta name="viewport" content="${escapeAttribute(viewport)}">`,
    `<title>${escapeText(head_.title)}</title>`,
    `<script src="${escapeAttribute(input.tailwindUrl)}"></script>`,
    ...(plainStyles === ""
      ? []
      : [`<style>${plainStyles.replace(/<\/style/gi, "<\\/style")}</style>`]),
    `<style type="text/tailwindcss">${styles.replace(/<\/style/gi, "<\\/style")}</style>`,
    ...headKept,
    "</head>",
    `<body${attributesText(bodyElement?.attrs ?? [])}>${body}${
      input.script === undefined
        ? ""
        : `<script>${input.script.replace(/<\/script/gi, "<\\/script")}</script>`
    }</body>`,
    "</html>",
  ].join("\n");

  return {
    document,
    live: { imports: plainStyles, styles, bodyAttributes, body },
    missingParts: [...missing],
    drawnBy,
  };
};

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

const resolveElement = (element: Element, resolve: (reference: string) => string) => {
  for (const attribute of element.attrs) {
    const name = attribute.name;
    if (URL_ATTRIBUTES.has(name)) attribute.value = resolve(attribute.value);
    else if (name === "srcset") attribute.value = resolveSrcset(attribute.value, resolve);
    else if (name === "href" && HREF_ELEMENTS.has(element.tagName.toLowerCase())) {
      attribute.value = resolve(attribute.value);
    } else if (name === "style") attribute.value = resolveCss(attribute.value, resolve);
  }
  if (element.tagName === "style") {
    for (const child of element.childNodes) {
      if (child.nodeName === "#text")
        (child as TextNode).value = resolveCss((child as TextNode).value, resolve);
    }
  }
};

const resolveSrcset = (value: string, resolve: (reference: string) => string) =>
  value
    .split(",")
    .map((candidate) => {
      const match = /^(\s*)(\S+)(.*)$/s.exec(candidate);
      return match ? `${match[1]}${resolve(match[2]!)}${match[3]}` : candidate;
    })
    .join(",");

const resolveCss = (css: string, resolve: (reference: string) => string) =>
  css.replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/g, (whole, quote: string, reference: string) => {
    const resolved = resolve(reference);
    return resolved === reference ? whole : `url(${quote || '"'}${resolved}${quote || '"'})`;
  });
