/**
 * What a copied piece needs to look where it is pasted as it looked where it was copied: beside its
 * markup, the theme's variables it uses (each theme's value; Tailwind's own where the source's
 * theme says none), the fonts and own utilities they need, the components it uses with those they
 * use, and what it inherited from the elements around it (`carryLook`). Landed in another design
 * (`landLook`): a name the target holds with the same value is used; one it does not hold is
 * brought; one it holds otherwise comes under a free name, which the pasted markup then says. The
 * target's own pages never change. Pasted where every name means the same, nothing is brought.
 */
import { parseFragment } from "parse5";

import { PARTS_FOLDER } from "./format.ts";
import { INSTANCE_PREFIX, partNameOf } from "./parts.ts";
import { addTheme, aliasOf, readTokens, renameToken, setToken, tokenUses } from "./tokens.ts";
import { splitVariants, tailwindClasses } from "./utilities.ts";

/** A theme variable as it was where it was copied: its value, and each theme's own. */
export interface CarriedToken {
  readonly name: string;
  readonly value: string;
  readonly themes: Readonly<Record<string, string>>;
}

/** What a piece inherits from the elements around it, each set by a class of theirs. */
export const INHERITED = [
  "family",
  "color",
  "size",
  "leading",
  "tracking",
  "weight",
  "align",
] as const;
export type InheritedProperty = (typeof INHERITED)[number];

/** One class of each inherited property, which an element's class sets when it replaces it. */
const PROBES: Readonly<Record<InheritedProperty, string>> = {
  family: "font-mono",
  color: "text-red-500",
  size: "text-xs",
  leading: "leading-none",
  tracking: "tracking-wide",
  weight: "font-bold",
  align: "text-center",
};
/** What stands where nothing around a piece says otherwise: Tailwind's page. */
const PAGE_DEFAULT: Readonly<Record<InheritedProperty, string>> = {
  family: "font-sans",
  color: "text-black",
  size: "text-base",
  leading: "leading-normal",
  tracking: "tracking-normal",
  weight: "font-normal",
  align: "text-start",
};

export interface CarriedLook {
  readonly tokens: ReadonlyArray<CarriedToken>;
  /** The theme's `@import` lines its fonts come from, and their `@font-face` blocks. */
  readonly fonts: ReadonlyArray<string>;
  /** The theme's own utilities it names (`@utility glass { … }`), by name. */
  readonly utilities: ReadonlyArray<{ readonly name: string; readonly text: string }>;
  /** Its components, with those they use. */
  readonly parts: ReadonlyArray<{ readonly file: string; readonly text: string }>;
  /**
   * Per property, the class it inherited where it was copied; null: the page's own; absent: it
   * sets it itself.
   */
  readonly inherited: Readonly<Partial<Record<InheritedProperty, string | null>>>;
}

const classesIn = (text: string): ReadonlyArray<string> =>
  [...text.matchAll(/\sclass\s*=\s*(["'])([^"']*)\1/giu)].flatMap(([, , list]) =>
    list!.split(/\s+/u).filter((one) => one !== ""),
  );
const utilityOf = (token: string) =>
  splitVariants(token)
    .utility.replace(/^!|!$/gu, "")
    .replace(/\/[^/]+$/u, "");

/** The `@utility` blocks of a theme, by name. */
const utilitiesOf = (theme: string): Map<string, string> =>
  new Map(
    [...theme.matchAll(/@utility\s+([\w-]+)\s*\{(?:[^{}]|\{[^{}]*\})*\}/gu)].map((found) => [
      found[1]!,
      found[0],
    ]),
  );

/** The component files a text uses: `<x-site-header>` is `parts/site-header.html`. */
const partsUsed = (text: string): ReadonlyArray<string> =>
  [...new Set([...text.matchAll(/<(x-[\w-]+)/gu)].map(([, tag]) => tag!))].flatMap((tag) => {
    const name = partNameOf(tag);
    return name === null || name === "set" ? [] : [`${PARTS_FOLDER}${name}.html`];
  });

/**
 * Per inherited property, the class the nearest element around sets it by (`around`: their class
 * lists, the nearest first), unless the piece's own `own` classes set it; null where none does.
 */
/**
 * What a theme's page rules (`body`, `html`, `:root`, also in `@layer base`) give every element,
 * as the class that says the same where one does: `font-family: var(--font-body)` is `font-body`.
 */
export const pageRulesOf = (theme: string | null): Partial<Record<InheritedProperty, string>> => {
  const rules = [
    ...(theme ?? "").matchAll(/(?:^|[\s,}])(?:body|html|:root)\s*(?:,[^{]*)?\{([^{}]*)\}/gu),
  ].map(([, body]) => body!);
  const found: Partial<Record<InheritedProperty, string>> = {};
  const token = (value: string) => /^var\(\s*--([\w-]+)\s*\)$/u.exec(value)?.[1] ?? null;
  const arbitrary = (value: string) => value.trim().replace(/\s+/gu, "_");
  for (const body of rules)
    for (const [, property, raw] of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/gu)) {
      const value = raw!.trim();
      const named = token(value);
      const of = (prefix: string, typed: string) =>
        named?.startsWith(prefix) === true
          ? named.slice(prefix.length)
          : `[${typed}${arbitrary(value)}]`;
      if (property === "font-family") found.family = `font-${of("font-", "family-name:")}`;
      else if (property === "color") found.color = `text-${of("color-", "color:")}`;
      else if (property === "font-size") found.size = `text-${of("text-", "length:")}`;
      else if (property === "line-height") found.leading = `leading-${of("leading-", "")}`;
      else if (property === "letter-spacing") found.tracking = `tracking-${of("tracking-", "")}`;
      else if (property === "font-weight") found.weight = `font-${of("font-weight-", "")}`;
      else if (property === "text-align") found.align = `text-${value}`;
    }
  return found;
};

/**
 * Per inherited property, the class the nearest element around sets it by (`around`: their class
 * lists, the nearest first), else what the theme's page rules give (`pageRulesOf`); null for the
 * page's own. A property the piece's own classes (`own`) set is left out: it keeps its own.
 */
export const inheritedOf = (
  around: ReadonlyArray<ReadonlyArray<string>>,
  own: ReadonlyArray<string>,
  theme: string | null,
): Partial<Record<InheritedProperty, string | null>> => {
  const page = pageRulesOf(theme);
  const classes = tailwindClasses(theme);
  const sets = (token: string, property: InheritedProperty) =>
    splitVariants(token).variants === "" &&
    classes.isReplacedBy(token, PROBES[property]) &&
    // A text style says the size, and with it its own line, spacing and weight.
    (property !== "color" || !classes.textStyles.has(utilityOf(token)));
  return Object.fromEntries(
    INHERITED.flatMap((property) => {
      if (own.some((token) => sets(token, property))) return [];
      for (const list of around) {
        const found = list.findLast((token) => sets(token, property));
        if (found !== undefined) return [[property, found]];
      }
      return [[property, page[property] ?? null]];
    }),
  );
};

/** A theme's variable by name, with Tailwind's own (`defaults`) where the theme says none. */
const tokensOf = (theme: string | null, defaults: string) => {
  const own = new Map(readTokens(theme ?? "").tokens.map((token) => [token.name, token]));
  const tailwind = new Map(readTokens(defaults).tokens.map((token) => [token.name, token]));
  return { own, tailwind, at: (name: string) => own.get(name) ?? tailwind.get(name) };
};

/** Whether a variable is a text style's own (`--text-title--line-height` of `--text-title`). */
const familyOf = (name: string) => {
  const at = name.indexOf("--", 2);
  return at < 0 ? name : name.slice(0, at);
};
const isMember = (name: string, of: string) => name === of || name.startsWith(`${of}--`);

/**
 * What `markup` needs beside itself, read where it was copied: `theme` and `parts` are the source
 * design's, `defaults` Tailwind's own theme, `around` the class lists of the elements around it
 * (the nearest first) and `own` its root's own classes.
 */
export const carryLook = (input: {
  readonly markup: string;
  readonly theme: string | null;
  readonly parts: ReadonlyMap<string, string>;
  readonly defaults: string;
  readonly around: ReadonlyArray<ReadonlyArray<string>>;
  readonly own: ReadonlyArray<string>;
}): CarriedLook => {
  const theme = input.theme ?? "";
  // The components, with those they use.
  const parts: Array<{ file: string; text: string }> = [];
  const queue = [...partsUsed(input.markup)];
  while (queue.length > 0) {
    const file = queue.shift()!;
    const text = input.parts.get(file);
    if (text === undefined || parts.some((part) => part.file === file)) continue;
    parts.push({ file, text });
    queue.push(...partsUsed(text));
  }
  const inherited = inheritedOf(input.around, input.own, input.theme);
  const own = utilitiesOf(theme);
  const named = [
    input.markup,
    ...parts.map((part) => part.text),
    ...Object.values(inherited).flatMap((one) =>
      typeof one === "string" ? [` class="${one}"`] : [],
    ),
  ];
  const utilities = [...new Set(named.flatMap((text) => classesIn(text).map(utilityOf)))].flatMap(
    (name) => {
      const text = own.get(name);
      return text === undefined ? [] : [{ name, text }];
    },
  );
  const all = [...named, ...utilities.map((each) => each.text)].join("\n");
  const known = tokensOf(input.theme, input.defaults);
  const names = new Set<string>();
  const add = (name: string) => {
    if (names.has(name)) return;
    const token = known.at(name);
    if (token === undefined) return;
    names.add(name);
    // What it points at, and a text style's own members.
    for (const value of [token.value, ...Object.values(token.themes)]) {
      const target = aliasOf(value);
      if (target !== null) add(target);
      for (const [, inner] of value.matchAll(/var\(\s*(--[\w-]+)/gu)) add(inner!);
    }
    for (const member of [...known.own.keys(), ...known.tailwind.keys()])
      if (member !== name && isMember(member, name)) add(member);
  };
  for (const name of new Set([...known.own.keys(), ...known.tailwind.keys()]))
    if (!name.includes("--", 2) && tokenUses(all, name) > 0) add(name);
  // The spacing step every numbered length is a multiple of.
  if (
    named.some((text) => classesIn(text).some((token) => /-\d+(?:\.\d+)?$/u.test(utilityOf(token))))
  )
    add("--spacing");
  const tokens = [...names].map((name) => {
    const token = known.at(name)!;
    return { name, value: token.value, themes: token.themes };
  });
  // The fonts its families name: their imports and faces.
  const families = tokens
    .filter((token) => token.name.startsWith("--font-") && !token.name.startsWith("--font-weight-"))
    .flatMap((token) => [token.value, ...Object.values(token.themes)])
    .flatMap((value) => value.split(",").map((one) => one.trim().replace(/^["']|["']$/gu, "")))
    .filter(
      (family) => family !== "" && !/^(?:serif|sans-serif|monospace|system-ui|ui-)/u.test(family),
    );
  const fonts = [
    ...[...theme.matchAll(/^@import[^\n]*$/gmu)].map(([line]) => line),
    ...[...theme.matchAll(/@font-face\s*\{[^}]*\}/gu)].map(([block]) => block),
  ].filter((text) =>
    families.some((family) => text.includes(family) || text.includes(family.replace(/\s+/gu, "+"))),
  );
  return { tokens, fonts, utilities, parts, inherited };
};

/** A name not taken by `taken`: `--color-brand-2`, `site-header-2`. */
const freeName = (name: string, taken: (name: string) => boolean): string => {
  for (let n = 2; ; n++) if (!taken(`${name}-${String(n)}`)) return `${name}-${String(n)}`;
};

const sameToken = (a: CarriedToken, b: CarriedToken | undefined, themes: ReadonlyArray<string>) =>
  b !== undefined &&
  a.value.trim() === b.value.trim() &&
  themes.every(
    (theme) => (a.themes[theme] ?? a.value).trim() === (b.themes[theme] ?? b.value).trim(),
  );

/** Each class of each `class="…"` of a text, changed by `change` (null leaves it). */
const mapClassTokens = (text: string, change: (utility: string) => string | null): string =>
  text.replace(
    /(\sclass\s*=\s*)(["'])([^"']*)\2/giu,
    (whole, head: string, quote: string, list: string) => {
      const next = list.replace(/[^\s]+/gu, (token) => {
        const at = token.lastIndexOf(":");
        const changed = change(token.slice(at + 1));
        return changed === null ? token : `${token.slice(0, at + 1)}${changed}`;
      });
      return next === list ? whole : `${head}${quote}${next}${quote}`;
    },
  );

/** Classes added to each top-level element of a fragment, before its own. */
const onRoots = (markup: string, classes: ReadonlyArray<string>): string => {
  if (classes.length === 0) return markup;
  const fragment = parseFragment(markup, { sourceCodeLocationInfo: true });
  const roots = fragment.childNodes.flatMap((node) =>
    "tagName" in node && node.sourceCodeLocation?.startTag !== undefined ? [node] : [],
  );
  let out = markup;
  for (const root of roots.toReversed()) {
    const start = root.sourceCodeLocation!.startTag!;
    const tag = markup.slice(start.startOffset, start.endOffset);
    const present = root.attrs.find((attr) => attr.name === "class");
    const added = classes.filter((one) => !(present?.value.split(/\s+/u) ?? []).includes(one));
    if (added.length === 0) continue;
    const next = present
      ? tag.replace(
          /(\sclass\s*=\s*)(["'])([^"']*)\2/iu,
          (_, head: string, quote: string, list: string) =>
            `${head}${quote}${[...added, list].join(" ").trim()}${quote}`,
        )
      : tag.replace(/^<([\w-]+)/u, `<$1 class="${added.join(" ")}"`);
    out = out.slice(0, start.startOffset) + next + out.slice(start.endOffset);
  }
  return out;
};

/** What a carried look leaves in the target: its theme (null: unchanged), new component files, and the markup as pasted. */
export interface LandedLook {
  readonly theme: string | null;
  readonly parts: ReadonlyArray<{ readonly file: string; readonly text: string }>;
  readonly markup: (markup: string) => string;
}

/**
 * The carried look landed in the target design: `theme` and `parts` its own, `defaults` Tailwind's
 * own theme, `inherited` what the pasted piece inherits where it lands (`inheritedOf`).
 */
export const landLook = (
  look: CarriedLook,
  target: {
    readonly theme: string | null;
    readonly parts: ReadonlyMap<string, string>;
    readonly defaults: string;
    readonly inherited: Readonly<Partial<Record<InheritedProperty, string | null>>>;
  },
): LandedLook => {
  const known = tokensOf(target.theme, target.defaults);
  const themes = [
    ...new Set([
      ...readTokens(target.theme ?? "").themes,
      ...look.tokens.flatMap((one) => Object.keys(one.themes)),
    ]),
  ];
  const taken = (name: string) =>
    known.at(name) !== undefined || look.tokens.some((one) => one.name === name);
  // A text style and its members move together: decided by the style's own variable.
  const renames = new Map<string, string>();
  const bring: CarriedToken[] = [];
  for (const token of look.tokens) {
    const family =
      familyOf(token.name) !== token.name &&
      look.tokens.some((one) => one.name === familyOf(token.name));
    if (family) continue;
    const members = look.tokens.filter((one) => isMember(one.name, token.name));
    const here = members.every((one) => sameToken(one, known.at(one.name), themes));
    if (here) continue;
    const free = members.every((one) => known.at(one.name) === undefined);
    const name = free ? token.name : freeName(token.name, taken);
    if (name !== token.name)
      for (const one of members) renames.set(one.name, one.name.replace(token.name, name));
    bring.push(...members);
  }
  const renamed = (text: string) => {
    let out = text;
    for (const [from, to] of renames) out = renameToken(out, from, to);
    return out;
  };
  // Its own utilities: the same used, another under a free name.
  const ownUtilities = utilitiesOf(target.theme ?? "");
  const utilityRenames = new Map<string, string>();
  const utilities: string[] = [];
  for (const { name, text } of look.utilities) {
    const at = renamed(text);
    const held = ownUtilities.get(name);
    if (held?.trim() === at.trim()) continue;
    const next = held === undefined ? name : freeName(name, (one) => ownUtilities.has(one));
    if (next !== name) utilityRenames.set(name, next);
    utilities.push(at.replace(/@utility\s+[\w-]+/u, `@utility ${next}`));
  }
  // Its components: the same used, another under a free name, every use of it renamed.
  const partRenames = new Map<string, string>();
  const partName = (file: string) => file.slice(PARTS_FOLDER.length).replace(/\.html$/u, "");
  const withParts = (text: string) => {
    let out = text;
    for (const [from, to] of partRenames)
      out = out.replace(
        new RegExp(`(</?)${INSTANCE_PREFIX}${from}(?=[\\s>/])`, "gu"),
        `$1${INSTANCE_PREFIX}${to}`,
      );
    return out;
  };
  const withUtilities = (text: string) =>
    utilityRenames.size === 0
      ? text
      : mapClassTokens(text, (utility) => {
          const bare = utility.replace(/^!|!$/gu, "");
          const to = utilityRenames.get(bare);
          return to === undefined ? null : utility.replace(bare, to);
        });
  const written = (text: string) => withParts(withUtilities(renamed(text)));
  for (const part of look.parts) {
    const held = target.parts.get(part.file);
    if (held === undefined || held === renamed(part.text)) continue;
    const free = freeName(partName(part.file), (one) =>
      target.parts.has(`${PARTS_FOLDER}${one}.html`),
    );
    partRenames.set(partName(part.file), free);
  }
  const parts = look.parts.flatMap((part) => {
    const file = `${PARTS_FOLDER}${partRenames.get(partName(part.file)) ?? partName(part.file)}.html`;
    const text = written(part.text);
    return target.parts.get(file) === text ? [] : [{ file, text }];
  });
  // The theme: what is brought, its fonts and utilities.
  let theme: string | null = null;
  if (bring.length > 0 || utilities.length > 0) {
    let out = target.theme ?? "";
    for (const token of bring) {
      const name = renames.get(token.name) ?? token.name;
      out = setToken(out, { name, theme: null, value: renamed(token.value) });
      for (const [one, value] of Object.entries(token.themes)) {
        out = addTheme(out, one);
        out = setToken(out, { name, theme: one, value: renamed(value) });
      }
    }
    const fonts = look.fonts.filter((text) => !out.includes(text.trim()));
    const imports = fonts.filter((text) => text.startsWith("@import"));
    const faces = fonts.filter((text) => !text.startsWith("@import"));
    out = `${imports.map((line) => `${line}\n`).join("")}${out.trimEnd()}\n${[...faces, ...utilities].map((text) => `\n${text}\n`).join("")}`;
    theme = out;
  }
  // What it inherited there and would inherit otherwise here goes onto its roots.
  const inherited = INHERITED.flatMap((property) => {
    if (!(property in look.inherited)) return [];
    const was = look.inherited[property] ?? null;
    const as = was === null ? PAGE_DEFAULT[property] : written(` class="${was}"`).slice(8, -1);
    const here = target.inherited[property] ?? PAGE_DEFAULT[property];
    return as === here ? [] : [as];
  });
  return {
    theme,
    parts,
    markup: (markup) => onRoots(written(markup), inherited),
  };
};
