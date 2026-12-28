/**
 * A screen or a component of a design as React: one module of clean JSX with the design's own
 * Tailwind classes, each component a component (its props with their choices as types and their
 * defaults, a slot `children`, a named slot a prop of its own, an instance's classes merged onto
 * its root), and the theme as CSS variables (`themeCss`, `:root` and each theme's own block).
 */
import { GRID_ATTRIBUTE } from "../grids.ts";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

import { deviceHeight } from "../format.ts";
import { blanksKeptIn } from "../tree.ts";
import { partFileOf, partNameOf, readPart } from "../parts.ts";
import { MASK_ATTRIBUTE } from "../naming.ts";
import { MOTION_CSS, MOTION_ROOT, MOVE_ATTRIBUTE } from "./play.ts";
import { applyEffects, effectsHolder } from "../shaders/effects.ts";
import { wholeTextStyles } from "../textStyles.ts";
import { reactConditions, type ReactConditions } from "./reactConditions.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const isElement = (node: ChildNode | ParentNode): node is Element => "tagName" in node;

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);
const BOOLEAN = new Set([
  "disabled",
  "checked",
  "readonly",
  "required",
  "selected",
  "multiple",
  "autofocus",
  "hidden",
  "open",
  "controls",
  "loop",
  "muted",
  "playsinline",
]);
/** HTML's and SVG's attribute names as React spells them. */
const RENAMED: Readonly<Record<string, string>> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  readonly: "readOnly",
  maxlength: "maxLength",
  minlength: "minLength",
  colspan: "colSpan",
  rowspan: "rowSpan",
  srcset: "srcSet",
  autocomplete: "autoComplete",
  autofocus: "autoFocus",
  crossorigin: "crossOrigin",
  enterkeyhint: "enterKeyHint",
  inputmode: "inputMode",
  playsinline: "playsInline",
  "xlink:href": "href",
  "xml:space": "xmlSpace",
};

/** `my-button` → `MyButton`; a name that would start with a digit gets a `Part`. */
const componentName = (name: string) => {
  const pascal = name
    .split(/[^a-zA-Z0-9]+/u)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join("");
  return /^[A-Z]/u.test(pascal) ? pascal : `Part${pascal}`;
};
/** `font-size` → `fontSize`, `data-x` and `aria-x` as they are. */
const camel = (name: string) =>
  /^(data|aria)-/u.test(name)
    ? name
    : name.replace(/[-:]([a-z])/gu, (_, letter: string) => letter.toUpperCase());
const propName = (name: string) => {
  const own = camel(name);
  return /^[a-zA-Z_$][\w$]*$/u.test(own) && own !== "class" && own !== "children"
    ? own
    : `${own.replace(/\W/gu, "_")}Prop`;
};

const quote = (text: string) => JSON.stringify(text);
/** Words as JSX text: braces and angle brackets kept as words. */
const jsxText = (text: string) => text.replace(/[{}<>]/gu, (character) => `{${quote(character)}}`);

/** A value that names props (`{variant}`, `€{amount}`) as a JSX expression; a plain one quoted. */
function valueOf(text: string, props: ReadonlySet<string>): string {
  const parts = text.split(/(\{[a-zA-Z0-9_-]+\})/u).filter((part) => part !== "");
  const named = parts.map((part) => {
    const match = /^\{([a-zA-Z0-9_-]+)\}$/u.exec(part);
    return match && props.has(match[1]!.toLowerCase())
      ? { prop: propName(match[1]!.toLowerCase()) }
      : { text: part };
  });
  // A JSX string knows no escapes: one that quoting would change (a quote, a backslash in a
  // face's name) stands as a JavaScript string instead.
  if (named.every((part) => "text" in part))
    return quote(text) === `"${text}"` ? quote(text) : `{${quote(text)}}`;
  if (named.length === 1 && "prop" in named[0]!) return `{${named[0].prop}}`;
  return `{\`${named
    .map((part) =>
      "prop" in part ? `\${${part.prop}}` : part.text.replace(/[`\\$]/gu, (c) => `\\${c}`),
    )
    .join("")}\`}`;
}

/** A style attribute as React's object. */
function styleOf(text: string): string {
  const entries = text
    .split(";")
    .map((declaration) => declaration.split(":"))
    .filter((pair) => pair.length >= 2 && pair[0]!.trim() !== "")
    .map(([name, ...value]) => {
      const property = name!.trim();
      const key = property.startsWith("--") ? quote(property) : camel(property.toLowerCase());
      return `${key}: ${quote(value.join(":").trim())}`;
    });
  return `{{ ${entries.join(", ")} }}`;
}

interface Writing {
  /** The part's own props, when writing a component's file. */
  readonly props: ReadonlySet<string>;
  readonly parts: ReadonlyMap<string, string>;
  /** Components the writing names, to be written beside it. */
  readonly used: Set<string>;
  /** The element that takes an instance's own classes: the component's root. */
  readonly root: Element | null;
  /** The screen's conditions, decided in its state; none in a component's own file. */
  readonly conditions: ReactConditions | null;
}

/**
 * An element shown only if its condition holds stands as `{holds && <element />}`.
 * `inLine`: the node stands among words on one line, where its own edge spaces part it from its
 * neighbours (`allowing</em>. Bring`, `<b>a</b> <i>b</i>`) and are kept as it has them.
 */
function write(node: ChildNode, indent: string, writing: Writing, inLine = false): string {
  const holds = isElement(node) ? (writing.conditions?.shownIf(node) ?? null) : null;
  if (holds === null) return writeNode(node, indent, writing, inLine);
  const once = writeNode(node, "", writing, inLine);
  if (!once.includes("\n")) return `${indent}{${holds} && ${once}}`;
  return `${indent}{${holds} && (\n${writeNode(node, `${indent}  `, writing, inLine)}\n${indent})}`;
}

function writeNode(node: ChildNode, indent: string, writing: Writing, inLine: boolean): string {
  if (node.nodeName === "#text") {
    const text = (node as DefaultTreeAdapterTypes.TextNode).value;
    // Its blanks and line breaks are its words' (`keepsBlanks`): as a string, which JSX keeps.
    const parent = (node as DefaultTreeAdapterTypes.TextNode).parentNode;
    if (parent !== null && blanksKeptIn(parent))
      return text === "" ? "" : `${indent}{${JSON.stringify(text)}}`;
    if (text.trim() === "") return inLine && text !== "" ? " " : "";
    const collapsed = text.replace(/\s+/gu, " ");
    const words = inLine ? collapsed : collapsed.trim();
    const props = writing.props;
    const inner =
      props.size > 0 && /\{[a-zA-Z0-9_-]+\}/u.test(words) ? valueOf(words, props) : jsxText(words);
    // A value written as an expression stands as one; plain words as they are.
    return `${indent}${inner.startsWith('"') || inner.startsWith('{"') ? jsxText(words) : inner}`;
  }
  if (node.nodeName === "#comment" || !isElement(node)) return "";
  const element = node;
  const tag = element.tagName;
  // A screen file's head (its name, its width) and its rules are no part of what it draws.
  if (tag === "script" || tag === "style" || tag === "title" || tag === "meta" || tag === "link")
    return "";
  if (tag === "slot") {
    const name = element.attrs.find((attribute) => attribute.name === "name")?.value;
    const prop = name ? propName(name) : "children";
    const fallback = element.childNodes
      .map((child) => write(child, "", writing))
      .filter(Boolean)
      .join(" ");
    return `${indent}{${prop}${fallback ? ` ?? <>${fallback}</>` : ""}}`;
  }
  const partName = partNameOf(tag);
  const partText = partName === null ? undefined : writing.parts.get(partFileOf(partName));
  const name = partName !== null && partText !== undefined ? componentName(partName) : tag;
  if (partName !== null && partText !== undefined) writing.used.add(partName);

  const attributes: string[] = [];
  const named: Array<[string, string]> = [];
  const nameOf = (raw: string) =>
    name !== tag && raw === "class"
      ? "className"
      : (RENAMED[raw] ?? (name !== tag ? propName(raw) : camel(raw)));
  const decided = writing.conditions?.attributes(element) ?? null;
  for (const attribute of element.attrs) {
    const raw = attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name;
    if (raw.startsWith("on")) continue;
    if (raw === "slot" || raw === GRID_ATTRIBUTE) continue;
    if (decided?.drop.has(raw)) continue;
    const own = nameOf(raw);
    if (raw === "style") {
      attributes.push(`style=${styleOf(attribute.value)}`);
      continue;
    }
    if (BOOLEAN.has(raw) && (attribute.value === "" || attribute.value === raw)) {
      attributes.push(own);
      continue;
    }
    let value = valueOf(attribute.value, writing.props);
    if (element === writing.root && raw === "class") {
      value = `{[${value.startsWith("{") ? value.slice(1, -1) : value}, className].filter(Boolean).join(" ")}`;
    }
    attributes.push(`${own}=${value}`);
  }
  // What its condition decides: its way, its state, its handlers (React's own names already).
  for (const [raw, value] of decided?.add ?? [])
    attributes.push(
      `${/^(?:on[A-Z]|default[A-Z]|checked$|value$)/u.test(raw) ? raw : nameOf(raw)}=${value}`,
    );
  if (element === writing.root && !element.attrs.some((attribute) => attribute.name === "class")) {
    attributes.push("className={className}");
  }
  // An instance's children that fill a named slot go to that slot's prop.
  const children = element.childNodes.filter(
    (child) =>
      !(
        child.nodeName === "#text" &&
        (child as DefaultTreeAdapterTypes.TextNode).value.trim() === ""
      ),
  );
  const own: ChildNode[] = [];
  for (const child of decided?.words ? [] : children) {
    const slot = isElement(child)
      ? child.attrs.find((attribute) => attribute.name === "slot")?.value
      : undefined;
    if (slot && name !== tag) named.push([propName(slot), write(child, "", writing).trim()]);
    else own.push(child);
  }
  for (const [prop, value] of named) attributes.push(`${prop}={${value}}`);
  const open = `${indent}<${name}${attributes.length > 0 ? ` ${attributes.join(" ")}` : ""}`;
  if (VOID.has(tag) || own.length === 0) return `${open} />`;
  const inline = own.every(
    (child) =>
      child.nodeName === "#text" ||
      (isElement(child) &&
        ["a", "span", "strong", "em", "b", "i", "br", "small", "code"].includes(child.tagName)),
  );
  if (inline) {
    const inner = element.childNodes
      .filter((child) => !isElement(child) || own.includes(child))
      .map((child) => write(child, "", writing, true))
      .join("")
      .trim();
    return `${open}>${inner}</${name}>`;
  }
  const inner = own.map((child) => write(child, `${indent}  `, writing)).filter(Boolean);
  return `${open}>\n${inner.join("\n")}\n${indent}</${name}>`;
}

/** One component's function, from its part file. */
function component(
  name: string,
  text: string,
  parts: ReadonlyMap<string, string>,
  used: Set<string>,
): string {
  const part = readPart(partFileOf(name), text);
  const fragment = parseFragment(text);
  const template = fragment.childNodes.find(
    (child): child is Element => isElement(child) && child.tagName === "template",
  );
  const content = template
    ? (template as Element & { content: DefaultTreeAdapterTypes.DocumentFragment }).content
    : fragment;
  const roots = content.childNodes.filter(isElement);
  const painted = withPaint(content, []);
  const props = new Set(part.props.map((prop) => prop.name.toLowerCase()));
  const writing: Writing = { props, parts, used, root: roots[0] ?? null, conditions: null };
  const body = content.childNodes.map((child) => write(child, "      ", writing)).filter(Boolean);
  const typed = part.props.map((prop) => {
    const type = prop.choices ? prop.choices.map(quote).join(" | ") : "string";
    return `${propName(prop.name)}?: ${type}`;
  });
  const slots = part.slots.map(
    (slot) => `${slot === "" ? "children" : propName(slot)}?: React.ReactNode`,
  );
  const fields = [...typed, ...slots, "className?: string"];
  const defaults = [
    ...part.props.map((prop) => `${propName(prop.name)} = ${quote(prop.fallback)}`),
    ...part.slots.map((slot) => (slot === "" ? "children" : propName(slot))),
    "className",
  ];
  const single = body.length === 1;
  const jsx = single ? body[0]!.replace(/^ {6}/gmu, "    ") : `    <>\n${body.join("\n")}\n    </>`;
  return `export function ${componentName(name)}({ ${defaults.join(", ")} }: { ${fields.join("; ")} }) {
${painted ? PAINT_IDS : ""}  return (
${painted ? ownIds(jsx) : jsx}
  );
}`;
}

/**
 * Puts a fragment's effects and outline masks in it as the page draws them: each element's filter
 * and mask pointing at one hidden `<svg>` at the end. `masks` are the `<mask>`s the page drew for
 * its text and drawing masks, in the order their groups stand (the runtime's, asked at export).
 * Whether anything was put in: the module then makes its ids its own per instance (`useId`).
 */
function withPaint(
  fragment: DefaultTreeAdapterTypes.DocumentFragment,
  masks: ReadonlyArray<string | null>,
): boolean {
  const filters: string[] = [];
  let maskAt = 0;
  const walk = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      applyEffects(child, filters);
      const first = child.childNodes.find(isElement);
      if (first?.attrs.some((attribute) => attribute.name === MASK_ATTRIBUTE)) {
        const drawn = masks[maskAt];
        maskAt += 1;
        if (drawn) {
          const id = `mate-mask-${maskAt}`;
          filters.push(drawn.replace(/id="[^"]*"/u, `id="${id}"`));
          const style = child.attrs.find((attribute) => attribute.name === "style");
          const own = style?.value.trim().replace(/;?$/u, "") ?? "";
          const value = `${own === "" ? "" : `${own};`}mask-image:url(#${id})`;
          if (style) style.value = value;
          else child.attrs.push({ name: "style", value });
        }
      }
      walk(child);
    }
  };
  walk(fragment);
  if (filters.length === 0) return false;
  fragment.childNodes.push(...parseFragment(effectsHolder(filters)).childNodes);
  return true;
}

/** The page's own ids (`mate-fx-…`, `mate-mask-…`) made the instance's, after `useId`'s `paint`. */
const ownIds = (jsx: string) =>
  jsx
    .replace(
      /([A-Za-z]+)="([^"\n]*mate-(?:fx|mask)-[^"\n]*)"/gu,
      (_, name: string, value: string) =>
        `${name}={\`${value.replace(/mate-(fx|mask)-/gu, "${paint}-mate-$1-")}\`}`,
    )
    .replace(
      /: "([^"\n]*mate-(?:fx|mask)-[^"\n]*)"/gu,
      (_, value: string) => `: \`${value.replace(/mate-(fx|mask)-/gu, "${paint}-mate-$1-")}\``,
    );

/** The line that gives an instance its own ids, React's `useId` without its colons. */
const PAINT_IDS = `  const paint = useId().replace(/[^\\w-]/gu, "");\n`;

/** The theme's variables as plain CSS: Tailwind's `@theme` as `:root`, each theme as it is. */
function themeCssOf(theme: string | null): string {
  if (theme === null) return "";
  return wholeTextStyles(
    theme,
    theme
      .replace(/@import\s+["']tailwindcss[^;]*;\s*/gu, "")
      // Tailwind's own statements are no CSS a page reads.
      .replace(/@(?:custom-variant|plugin|source|config|reference)\b[^;{]*;\s*/gu, "")
      .replace(/@theme\s*(?:inline\s*|static\s*)?\{/gu, ":root {")
      .trim(),
  ).trim();
}

/** The text of every `<style>` in a piece of markup (a part's template content too), in order. */
function styleRulesOf(parent: ParentNode): string {
  const out: string[] = [];
  const visit = (node: ParentNode) => {
    for (const child of node.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === "style") {
        const text = child.childNodes
          .map((each) => (each as { value?: string }).value ?? "")
          .join("")
          .trim();
        if (text !== "") out.push(text);
        continue;
      }
      visit(
        child.tagName === "template" ? (child as DefaultTreeAdapterTypes.Template).content : child,
      );
    }
  };
  visit(parent);
  return out.join("\n");
}

/**
 * How a screen's press moves to the next (its `data-motion`), as the design plays: the browser's
 * own view transition, `motionCss` read off the page's root while it runs, and for `smart` what
 * both screens hold under one `data-move` name moving to its new place. `show` puts the next
 * screen on the page at once, as `flushSync(() => setScreen(next))`.
 */
const MOVE_TO = `
/** How each motion looks: put it in the page's stylesheet. */
export const motionCss = ${JSON.stringify(MOTION_CSS)};

/** Moves to the next screen as a press's \`data-motion\` says; \`show\` puts it on the page at once (\`flushSync\`). */
export function moveTo(motion: string | undefined, show: () => void, back = false): void {
  const root = document.documentElement;
  if (!motion || motion === "none" || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    show();
    return;
  }
  const moving = () => [...document.querySelectorAll<HTMLElement>("[${MOVE_ATTRIBUTE}]")].filter((element) => getComputedStyle(element).display !== "inline");
  const named = (on: boolean) => {
    if (motion === "smart") for (const element of moving()) element.style.viewTransitionName = on ? element.getAttribute("${MOVE_ATTRIBUTE}")! : "";
  };
  root.setAttribute("${MOTION_ROOT.motion}", motion);
  if (back) root.setAttribute("${MOTION_ROOT.back}", "");
  named(true);
  const transition = document.startViewTransition(() => {
    show();
    named(true);
  });
  void transition.finished.finally(() => {
    named(false);
    root.removeAttribute("${MOTION_ROOT.motion}");
    root.removeAttribute("${MOTION_ROOT.back}");
  });
}`;

/**
 * The module for a screen (its body) or an element (its markup): its components first, each once,
 * then the screen as the default export.
 */
/**
 * A whole screen's body as the page's own box: its ground and classes, as wide as the page and
 * at least as tall as it stands on the canvas, the place what stands free is placed against. A
 * piece of a screen has no body and stays as it is.
 */
function pageBox(markup: string): string {
  const viewport = /<meta\b[^>]*name=["']viewport["'][^>]*>/iu.exec(markup)?.[0] ?? "";
  const width = Number(/\bwidth\s*=\s*(\d+)/u.exec(viewport)?.[1] ?? Number.NaN);
  const body = /<body\b([^>]*)>/iu.exec(markup);
  if (!body || !(width > 0)) return markup.replace(/<\/?body[^>]*>/giu, "");
  const named = Number(/\bheight\s*=\s*(\d+)/u.exec(viewport)?.[1] ?? Number.NaN);
  const height = named > 0 ? named : deviceHeight(width);
  const own = /\bclass\s*=\s*"([^"]*)"/u.exec(body[1] ?? "")?.[1]?.trim() ?? "";
  const classes = `relative w-[${width}px] ${named > 0 ? `h-[${height}px] overflow-hidden` : `min-h-[${height}px]`}${own ? ` ${own}` : ""}`;
  return markup
    .replace(/<body\b[^>]*>/iu, `<div class="${classes}">`)
    .replace(/<\/body\s*>/iu, "</div>");
}

export function toReact(input: {
  /** The screen's or element's name, as the person reads it: `Home`, `Plan card`. */
  readonly name: string;
  /** Its markup as the design writes it: Tailwind classes, instances `<x-name>`. */
  readonly markup: string;
  readonly parts: ReadonlyMap<string, string>;
  readonly theme: string | null;
  /** The `<mask>`s the page drew for its text and drawing masks, in the order they stand. */
  readonly masks?: ReadonlyArray<string | null>;
}): string {
  const used = new Set<string>();
  const fragment = parseFragment(pageBox(input.markup));
  const painted = withPaint(fragment, input.masks ?? []);
  const conditions = reactConditions(fragment);
  const writing: Writing = { props: new Set(), parts: input.parts, used, root: null, conditions };
  const body = fragment.childNodes.map((child) => write(child, "      ", writing)).filter(Boolean);
  // Each component the screen names, and those they name in turn, once.
  const written = new Map<string, string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const name of [...used]) {
      if (written.has(name)) continue;
      const text = input.parts.get(partFileOf(name));
      if (text === undefined) continue;
      written.set(name, component(name, text, input.parts, used));
      grew = true;
    }
  }
  const theme = themeCssOf(input.theme);
  // The page's own rules (a `<style>` a pasted page or a Mate wrote) are no JSX: they travel as
  // CSS beside the theme's, so what leans on them keeps its look.
  const rules = [
    styleRulesOf(fragment),
    ...[...written.keys()].map((name) =>
      styleRulesOf(parseFragment(input.parts.get(partFileOf(name)) ?? "")),
    ),
  ]
    .filter((each) => each !== "")
    .join("\n");
  // One element shown only if is an expression: it stands inside a fragment.
  const jsx =
    body.length === 1 && !body[0]!.trimStart().startsWith("{")
      ? body[0]!.replace(/^ {6}/gmu, "    ")
      : `    <>\n${body.join("\n")}\n    </>`;
  // One component standing alone with nothing of its own is that component: the module's default
  // is it. Any other screen takes a name no component of it has.
  const elements = fragment.childNodes.filter(
    (child): child is DefaultTreeAdapterTypes.Element => "tagName" in child,
  );
  const alone =
    elements.length === 1 &&
    body.length === 1 &&
    partNameOf(elements[0]!.tagName) !== null &&
    elements[0]!.attrs.length === 0 &&
    elements[0]!.childNodes.every(
      (child) => !("tagName" in child) && (child as { value?: string }).value?.trim() === "",
    )
      ? partNameOf(elements[0]!.tagName)
      : null;
  const names = new Set([...written.keys()].map((name) => componentName(name)));
  let own = componentName(input.name || "Screen");
  while (names.has(own)) own = `${own}Screen`;
  // What another screen holds comes as the screen's props; what it holds itself, as its state.
  const given =
    conditions.props.length === 0
      ? ""
      : `{ ${conditions.props.map((prop) => `${prop} = ""`).join(", ")} }: { ${conditions.props
          .map((prop) => `${prop}?: string`)
          .join("; ")} }`;
  const state = conditions.state.map((line) => `${line}\n`).join("");
  const screen =
    alone !== null && written.has(alone)
      ? `export default ${componentName(alone)};`
      : `export default function ${own}(${given}) {
${state}${painted ? PAINT_IDS : ""}  return (
${painted ? ownIds(jsx) : jsx}
  );
}`;
  const usesIds = painted || [...written.values()].some((text) => text.includes(PAINT_IDS));
  // A screen whose presses move to another carries how: the same stylesheet and rule as Play.
  const moves = /\sdata-motion=["']?(?!none\b)[a-z]/iu.test(input.markup);
  return [
    `import type React from "react";`,
    ...(usesIds || state !== ""
      ? [
          `import { ${[...(state !== "" ? ["useState"] : []), ...(usesIds ? ["useId"] : [])].join(", ")} } from "react";`,
        ]
      : []),
    ...(moves ? [MOVE_TO] : []),
    ...(theme
      ? [
          `\n/** The design's variables, as CSS: put them in the page's stylesheet beside Tailwind. */\nexport const themeCss = ${JSON.stringify(theme)};`,
        ]
      : []),
    ...(rules
      ? [
          `\n/** The page's own rules, as CSS: put them in the page's stylesheet beside Tailwind. */\nexport const pageCss = ${JSON.stringify(rules)};`,
        ]
      : []),
    ...[...written.values()].map((text) => `\n${text}`),
    `\n${screen}\n`,
  ].join("\n");
}
