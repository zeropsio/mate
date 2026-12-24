/**
 * A design system's pages, drawn from `theme.css` alone: its colours in every theme side by side,
 * its type at its real sizes, its spacing, corners and shadows. Each is a plain screen of the
 * design that follows the theme's variables, so a value changed in the theme shows there as it
 * does everywhere; its text is drawn again when the theme gains, loses or changes a variable, for
 * as long as nobody changed the page by hand (`drawnFrom`).
 */
import {
  designFileKind,
  EMPTY_MANIFEST,
  MANIFEST_FILE,
  textHash,
  THEME_FILE,
  writeManifest,
} from "./format.ts";
import type { DesignPart, DesignToken } from "./model.ts";
import { partWords, readPart } from "./parts.ts";
import { readScreen, standsWide } from "./tree.ts";
import { aliasOf, bringInTheme, readTokens, themeAgreed, type ThemeDifference } from "./tokens.ts";
import { withAppTextStyles } from "./textStyles.ts";
import { designLengths } from "./utilities.ts";

export type SystemPageKind =
  | "colours"
  | "type"
  | "spacing"
  | "corners"
  | "shadows"
  /** Every component of the design, a component a row, its states across. */
  | "components";

export interface SystemPage {
  readonly kind: SystemPageKind;
  readonly file: string;
  readonly text: string;
}

/**
 * The pages in the order they stand, each with its screen's name and width, and the row it starts
 * in: colours and type, then the three measures as wide together as those two, then the
 * components, whose pages of every state follow them. Three rows nearly as wide as they are tall
 * stand whole in a panel beside the conversation, large enough to be read.
 */
const PAGES: ReadonlyArray<{
  readonly kind: SystemPageKind;
  readonly title: string;
  readonly width: number;
  readonly row: number;
}> = [
  { kind: "colours", title: "Colours", width: 1440, row: 0 },
  { kind: "type", title: "Type", width: 1440, row: 0 },
  { kind: "spacing", title: "Spacing", width: 960, row: 1 },
  { kind: "corners", title: "Corners", width: 960, row: 1 },
  { kind: "shadows", title: "Shadows", width: 960, row: 1 },
  { kind: "components", title: "Components", width: 1440, row: 2 },
];

export const systemPageFile = (kind: SystemPageKind): string => `${kind}.html`;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** Tailwind's own scales, where a theme states none of its own: what a design's classes draw. */
const TEXT_SCALE: ReadonlyArray<readonly [string, number]> = [
  ["7xl", 4.5],
  ["6xl", 3.75],
  ["5xl", 3],
  ["4xl", 2.25],
  ["3xl", 1.875],
  ["2xl", 1.5],
  ["xl", 1.25],
  ["lg", 1.125],
  ["base", 1],
  ["sm", 0.875],
  ["xs", 0.75],
];
const RADIUS_SCALE: ReadonlyArray<readonly [string, number]> = [
  ["xs", 0.125],
  ["sm", 0.25],
  ["md", 0.375],
  ["lg", 0.5],
  ["xl", 0.75],
  ["2xl", 1],
  ["3xl", 1.5],
  ["4xl", 2],
];
const SHADOW_SCALE = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"] as const;
const SPACING_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32] as const;

/** A theme that resets a namespace (`--radius-*: initial`) keeps none of Tailwind's own there. */
const resets = (theme: string, namespace: string) =>
  new RegExp(`--${namespace}-\\*\\s*:\\s*initial`, "u").test(theme);

/** `--color-brand-ink` → `brand-ink`; a variable of no known namespace keeps its whole name. */
const bareOf = (name: string, namespace: string) =>
  name.startsWith(`--${namespace}-`) ? name.slice(namespace.length + 3) : name.slice(2);

/** The class that draws with a variable: the theme's own utility, else the variable by name. */
const classOf = (
  utility: string,
  name: string,
  namespace: string,
  hint: string | null = null,
): string =>
  name.startsWith(`--${namespace}-`)
    ? `${utility}-${name.slice(namespace.length + 3)}`
    : `${utility}-[${hint === null ? "" : `${hint}:`}var(${name})]`;

const first = (tokens: ReadonlyArray<DesignToken>, namespace: string, names: RegExp) =>
  tokens.find((token) => names.test(bareOf(token.name, namespace)));

/** How an app's own page stands: its ground, its words' colour and face, light or dark. */
interface PageLook {
  readonly background?: string;
  readonly color?: string;
  readonly font?: string;
  readonly scheme?: string;
}

/** The elements whose look is the page's own: the document, its body and the app's root element. */
const PAGE_ROOT = /^(?:html|body|:root|#app|#root|#__next)$/u;
/** A ground that is one colour (a value or a variable), never a picture or a gradient. */
const ONE_COLOUR =
  /^(?:var\(\s*--[\w-]+\s*\)|#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)|[a-z]+)$/iu;

/**
 * The page's own look as a stylesheet says it: the last `background`, `color`, `font-family` and
 * `color-scheme` it gives the document, its body or the app's root, at its top level or in
 * Tailwind's base layer. What it says under a media query or a theme of its own is left: the
 * theme's variables say that.
 */
export const pageLookOf = (css: string): PageLook => {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  const look: { background?: string; color?: string; font?: string; scheme?: string } = {};
  const visit = (from: number, to: number) => {
    let depth = 0;
    let start = from;
    let open = -1;
    for (let at = from; at < to; at++) {
      const char = text[at]!;
      if (char === '"' || char === "'") {
        const end = text.indexOf(char, at + 1);
        at = end < 0 ? to : end;
      } else if (char === "{") {
        if (depth === 0) open = at;
        depth++;
      } else if (char === "}") {
        depth--;
        if (depth === 0 && open >= 0) {
          const prelude = text.slice(start, open).trim();
          if (/^@layer\s+base$/u.test(prelude)) visit(open + 1, at);
          else if (prelude.split(",").some((selector) => PAGE_ROOT.test(selector.trim()))) {
            for (const declaration of text.slice(open + 1, at).split(";")) {
              const colon = declaration.indexOf(":");
              if (colon < 0) continue;
              const name = declaration.slice(0, colon).trim().toLowerCase();
              const value = declaration
                .slice(colon + 1)
                .replace(/!important/u, "")
                .trim();
              if (value === "" || /^(?:inherit|initial|unset|transparent|none)$/u.test(value))
                continue;
              if ((name === "background" || name === "background-color") && ONE_COLOUR.test(value))
                look.background = value;
              else if (name === "color") look.color = value;
              else if (name === "font-family") look.font = value;
              else if (name === "color-scheme") look.scheme = value;
            }
          }
          open = -1;
          start = at + 1;
        }
      } else if (char === ";" && depth === 0) start = at + 1;
    }
  };
  visit(0, text.length);
  return look;
};

/** The page's own look as the theme's base rule, which every screen of the design stands on. */
const pageLookRule = (look: PageLook): string => {
  const body = [
    look.background === undefined ? null : `  background: ${look.background};`,
    look.color === undefined ? null : `  color: ${look.color};`,
    look.font === undefined ? null : `  font-family: ${look.font};`,
  ].filter((line): line is string => line !== null);
  return [
    look.scheme === undefined ? null : `html {\n  color-scheme: ${look.scheme};\n}`,
    body.length === 0 ? null : `body {\n${body.join("\n")}\n}`,
  ]
    .filter((rule): rule is string => rule !== null)
    .join("\n");
};

/**
 * A value as the arbitrary class of `utility`: `var(--abyss)` stays, spaces read as `_`, and a
 * family's double quotes become single ones, which a class attribute holds.
 */
const arbitrary = (utility: string, value: string, hint: string | null = null) =>
  `${utility}-[${hint === null ? "" : `${hint}:`}${value
    .trim()
    .replaceAll('"', "'")
    .replace(/\s*,\s*/gu, ",")
    .replace(/\s+/gu, "_")}]`;

interface DrawnPart {
  readonly part: DesignPart;
  readonly text: string;
}

interface Read {
  readonly theme: string;
  /** The design's own components, by name. */
  readonly parts: ReadonlyArray<DrawnPart>;
  /** Where the app states a variable otherwise than the design does now. */
  readonly app: ReadonlyArray<ThemeDifference>;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly themes: ReadonlyArray<string>;
  readonly colors: ReadonlyArray<DesignToken>;
  readonly fonts: ReadonlyArray<DesignToken>;
  /** The classes of the page's own ground, words and marks, from the theme where it names them. */
  readonly ground: string;
  readonly ink: string;
  readonly raised: string;
  readonly mark: string;
  readonly body: string;
  /** The face the page's own rule gives its words, where the theme names no font. */
  readonly face: string | null;
  /** The theme says nothing yet (no stylesheet held the app's look): no page draws a value. */
  readonly unread: boolean;
}

const read = (
  theme: string,
  parts: ReadonlyArray<DrawnPart> = [],
  app: ReadonlyArray<ThemeDifference> = [],
): Read => {
  const { tokens, themes } = readTokens(theme);
  const colors = tokens.filter((token) => token.kind === "color");
  const fonts = tokens.filter((token) => token.kind === "font");
  // The page's own look where the theme says it, else the colours its names make the ground and ink.
  const look = pageLookOf(theme);
  const ground = first(colors, "color", /^(?:paper|page|background|ground|bg|canvas|base)$/u);
  const ink = first(colors, "color", /^(?:ink|foreground|text|fg|content)$/u);
  const raised = first(colors, "color", /^(?:surface|card|raised|popover|panel)$/u);
  const mark = first(colors, "color", /^(?:brand|primary|accent)$/u);
  const body = first(fonts, "font", /^(?:body|sans|text|base)$/u) ?? fonts[0];
  return {
    theme,
    parts,
    app,
    tokens,
    // Only the first axis's themes stand side by side: a second axis has its own switch.
    themes: themes.filter((key) => !key.includes("=") && !key.includes("+")),
    colors,
    fonts,
    ground:
      look.background !== undefined
        ? arbitrary("bg", look.background, "color")
        : ground === undefined
          ? "bg-white"
          : classOf("bg", ground.name, "color"),
    ink:
      look.color !== undefined
        ? arbitrary("text", look.color, "color")
        : ink === undefined
          ? "text-neutral-950"
          : classOf("text", ink.name, "color"),
    // A surface that stands off the ground, where the theme names none: on a ground the page's own
    // rule paints, often a dark one, a shadow shows only around something a little lighter.
    raised:
      raised !== undefined
        ? classOf("bg", raised.name, "color")
        : look.background !== undefined
          ? "bg-current/8"
          : ground === undefined
            ? "bg-white"
            : classOf("bg", ground.name, "color"),
    mark: mark === undefined ? "bg-current" : classOf("bg", mark.name, "color"),
    body:
      body !== undefined
        ? classOf("font", body.name, "font", "family-name")
        : look.font !== undefined
          ? arbitrary("font", look.font, "family-name")
          : "font-sans",
    face: look.font ?? null,
    unread: tokens.length === 0 && Object.keys(look).length === 0,
  };
};

/** A theme as a person names it: `dark` is Dark; the unnamed base is Light beside a dark one. */
const themeWord = (theme: string | null, all: ReadonlyArray<string>) =>
  theme === null
    ? all.includes("dark")
      ? "Light"
      : "Base"
    : theme.charAt(0).toUpperCase() + theme.slice(1);

/** A value as short as it can be said: a variable it points at by that one's name. */
const valueWords = (value: string) => {
  const target = /^var\(\s*--(?:color-|font-)?([\w-]+)\s*\)$/u.exec(value.trim())?.[1];
  return target ?? value.trim().replace(/\s+/gu, " ");
};

const DRAWN_META = "canvas-drawn";
/** The kind a page of one component's states is drawn as: `states:button`. */
const STATES = "states";
const UNSEALED = "00000000";
const DRAWN = new RegExp(`<meta name="${DRAWN_META}" content="([\\w:-]+) ([0-9a-f]{8})" />`, "u");

/**
 * A drawn page's own `<html>` tag: the theme a person shows the page in is written there
 * (`data-theme`), which is how it is looked at and no change of what it draws.
 */
const SHOWN_IN = /<html[^>]*>/u;

/** A drawn page's seal: its text's short name with the seal's own place blank. */
const sealOf = (unsealed: string) => textHash(unsealed);

const QUIET = "font-mono text-xs opacity-60";
/** A measure under a tile of the pages of measures, which are read from further away. */
const MEASURE = "font-mono text-sm opacity-60";

const head = (title: string, note: string) =>
  [
    `  <header data-name="Head" class="flex items-end justify-between gap-10 border-b border-current/15 pb-8">`,
    `    <h1 class="text-7xl leading-none font-semibold tracking-tight">${escapeText(title)}</h1>`,
    note === "" ? null : `    ${note}`,
    `  </header>`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

const page = (
  input: Read,
  spec: {
    readonly kind: SystemPageKind | typeof STATES;
    readonly title: string;
    readonly width: number;
    /** The component a page of its states is of. */
    readonly of?: string;
  },
  parts: { readonly note: string; readonly body: string; readonly style?: string },
): string => {
  const text = [
    "<!doctype html>",
    "<html>",
    "<head>",
    `<title>${escapeText(spec.title)}</title>`,
    `<meta name="viewport" content="width=${String(spec.width)}" />`,
    `<meta name="${DRAWN_META}" content="${spec.kind}${spec.of === undefined ? "" : `:${spec.of}`} ${UNSEALED}" />`,
    parts.style === undefined ? null : `<style>\n${parts.style}\n</style>`,
    "</head>",
    `<body class="${input.ground} ${input.ink} ${input.body} ${spec.width > 720 ? "p-20" : "p-14"}">`,
    head(spec.title, parts.note),
    parts.body,
    "</body>",
    "</html>",
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  return text.replace(UNSEALED, sealOf(text));
};

/**
 * Where a page's values are still to come, its room stands empty under its title: the canvas asks
 * for them over it, the page itself says nothing it does not know.
 */
const TO_COME = `  <section data-name="To come" class="mt-14 h-[32rem] rounded-3xl border-2 border-dashed border-current/15"></section>`;

/** The colour written over a ground, where the theme names one: `brand-ink` on `brand`. */
const inkOn = (token: DesignToken, colors: ReadonlyArray<DesignToken>) => {
  const bare = bareOf(token.name, "color");
  const names = new Set([
    `${bare}-ink`,
    `${bare}-foreground`,
    `${bare}-fg`,
    `${bare}-text`,
    `${bare}-content`,
    `on-${bare}`,
  ]);
  return colors.find((other) => names.has(bareOf(other.name, "color")));
};

/** One colour in every theme, side by side; its base half holds whatever theme the page is shown in. */
const swatchHalves = (input: Read, token: DesignToken, shape: string) => {
  const on = inkOn(token, input.colors);
  const look = `${shape} ${classOf("bg", token.name, "color")}${on === undefined ? "" : ` ${classOf("text", on.name, "color")}`}`;
  const words = on === undefined ? "" : `<span class="text-sm font-medium">Aa</span>`;
  // A theme that says nothing of its own about this colour, or of what is written on it, is not
  // drawn beside the base: one colour is one swatch.
  const themed = input.themes.filter(
    (theme) => token.themes[theme] !== undefined || on?.themes[theme] !== undefined,
  );
  return [
    `<div data-base class="${look}">${words}</div>`,
    ...themed.map(
      (theme) => `<div data-theme="${escapeAttribute(theme)}" class="${look}">${words}</div>`,
    ),
  ];
};

/**
 * Said under a variable's own value where the app states it otherwise: the app's value, in the
 * theme it holds there, a colour with a spot of it. The page says where the two differ; the
 * presses that bring one side along are the canvas's.
 */
const appLines = (input: Read, name: string): ReadonlyArray<string> =>
  input.app
    .filter((difference) => difference.name === name && difference.design !== null)
    .map((difference) => {
      const spot = input.colors.some((token) => token.name === name)
        ? `<span class="size-2.5 shrink-0 rounded-full outline outline-current/25" style="background: ${escapeAttribute(difference.app)}"></span>`
        : "";
      const where = difference.theme === null ? "app" : `app ${difference.theme}`;
      return `<span data-name="Differs from the app" class="flex min-w-0 items-center gap-1.5 font-mono text-xs">${spot}<span class="truncate">≠ ${escapeText(where)} ${escapeText(valueWords(difference.app))}</span></span>`;
    });

/**
 * The lines of a tile's differences hang under its caption, in the gap before the next row: a
 * value that comes to differ, or stops, moves nothing else on the page.
 */
const hanging = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  lines.length === 0
    ? []
    : [
        `<span class="absolute inset-x-0 top-full mt-1 flex flex-col gap-0.5">${lines.join("")}</span>`,
      ];

const colourTile = (input: Read, token: DesignToken) => {
  const bare = bareOf(token.name, "color");
  const values = [token.value, ...input.themes.map((theme) => token.themes[theme] ?? "")].filter(
    (value, index, all) => value !== "" && all.indexOf(value) === index,
  );
  return [
    `    <figure data-name="${escapeAttribute(bare)}" class="flex min-w-0 flex-col gap-3">`,
    `      <div class="flex h-28 overflow-hidden rounded-xl outline -outline-offset-1 outline-current/10">`,
    ...swatchHalves(input, token, "flex flex-1 items-end p-3").map((half) => `        ${half}`),
    `      </div>`,
    `      <figcaption class="relative flex min-w-0 flex-col gap-0.5">`,
    `        <span class="truncate text-sm font-medium">${escapeText(bare)}</span>`,
    ...values.map(
      (value) => `        <span class="truncate ${QUIET}">${escapeText(valueWords(value))}</span>`,
    ),
    ...hanging(appLines(input, token.name)).map((line) => `        ${line}`),
    `      </figcaption>`,
    `    </figure>`,
  ].join("\n");
};

/** Colours named by a number on one stem (`moss-100` … `moss-900`) stand as one strip. */
const rampsOf = (colors: ReadonlyArray<DesignToken>) => {
  const stems = new Map<string, DesignToken[]>();
  for (const token of colors) {
    const stem = /^(.+)-\d{2,3}$/u.exec(bareOf(token.name, "color"))?.[1];
    if (stem === undefined) continue;
    stems.set(stem, [...(stems.get(stem) ?? []), token]);
  }
  return new Map([...stems].filter(([, steps]) => steps.length >= 3));
};

const coloursPage = (input: Read): string => {
  const ramps = rampsOf(input.colors);
  const inRamp = new Set([...ramps.values()].flat().map((token) => token.name));
  // A colour that only names the app's own of the same name (`--color-background:
  // var(--background)`, as Tailwind's `@theme inline` mirrors shadcn's) is that one, said once.
  const mirrors = (token: DesignToken) => {
    const target = aliasOf(token.value);
    return (
      target !== null &&
      bareOf(token.name, "color") === bareOf(target, "color") &&
      input.colors.some((other) => other.name === target)
    );
  };
  const single = input.colors.filter((token) => !inRamp.has(token.name) && !mirrors(token));
  const legend =
    input.themes.length === 0
      ? ""
      : `<p class="flex items-center gap-3 ${QUIET}">${[null, ...input.themes]
          .map((theme) => `<span>${escapeText(themeWord(theme, input.themes))}</span>`)
          .join(`<span class="h-3 border-l border-current/40"></span>`)}</p>`;
  const body = [
    single.length === 0
      ? null
      : [
          `  <section data-name="Colours" class="mt-14 grid grid-cols-6 gap-x-6 gap-y-10">`,
          ...single.map((token) => colourTile(input, token)),
          `  </section>`,
        ].join("\n"),
    ...[...ramps].map(([stem, steps]) =>
      [
        `  <section data-name="${escapeAttribute(stem)}" class="mt-14 flex flex-col gap-3">`,
        `    <h2 class="text-sm font-medium">${escapeText(stem)}</h2>`,
        `    <div class="flex overflow-hidden rounded-xl outline -outline-offset-1 outline-current/10">`,
        ...steps.map(
          (token) =>
            `      <div class="flex flex-1 flex-col">${swatchHalves(input, token, "h-12").join("")}</div>`,
        ),
        `    </div>`,
        `    <div class="flex ${QUIET}">${steps
          .map(
            (token) =>
              `<span class="flex-1">${escapeText(bareOf(token.name, "color").slice(stem.length + 1))}</span>`,
          )
          .join("")}</div>`,
        `  </section>`,
      ].join("\n"),
    ),
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
  // The base half keeps the base's values under any theme the page is shown in.
  const style = `[data-base] {\n${input.colors
    .filter((token) => token.value !== "")
    .map((token) => `  ${token.name}: ${token.value};`)
    .join("\n")}\n}`;
  return page(input, PAGES[0]!, { note: legend, body, style });
};

/** A font's first family, as it is called: `"Iowan Old Style", Georgia, serif` → Iowan Old Style. */
const familyOf = (value: string) =>
  (value.split(",")[0] ?? "").trim().replace(/^(["'])(.*)\1$/u, "$2");

const pxWords = (px: number) => `${String(Number(px.toFixed(2)))} px`;

const typePage = (input: Read): string => {
  const lengths = designLengths(input.theme);
  const faces =
    input.fonts.length > 0
      ? input.fonts.map((token) => ({
          name: bareOf(token.name, "font"),
          family: familyOf(token.value) || bareOf(token.name, "font"),
          value: valueWords(token.value),
          look: classOf("font", token.name, "font", "family-name"),
        }))
      : input.face !== null
        ? [
            {
              name: "body",
              family: familyOf(input.face),
              value: valueWords(input.face),
              look: input.body,
            },
          ]
        : [{ name: "sans", family: "Sans", value: "", look: "font-sans" }];
  const big = faces.find((face) => /display|head|title|serif/u.test(face.name)) ?? faces[0]!;
  const small = faces.find((face) => /body|sans|text|base/u.test(face.name)) ?? faces[0]!;
  const stated = input.tokens
    .filter((token) => /^--text-[\w.]+$/u.test(token.name) && !token.name.includes("--", 2))
    .map((token) => ({
      name: token.name.slice(7),
      px: lengths.px(token.value),
      value: token.value,
    }));
  const sizes = [
    ...stated,
    ...(resets(input.theme, "text") ? [] : TEXT_SCALE)
      .filter(([name]) => !stated.some((size) => size.name === name))
      .map(([name, rem]) => ({ name, px: rem * lengths.root, value: "" })),
  ].toSorted((a, b) => (b.px ?? 0) - (a.px ?? 0));
  const body = [
    ...faces.map((face) =>
      [
        `  <section data-name="${escapeAttribute(face.name)}" class="grid grid-cols-[14rem_1fr] gap-x-10 border-b border-current/15 py-12">`,
        `    <div class="flex min-w-0 flex-col gap-1">`,
        `      <span class="text-sm font-medium">${escapeText(face.name)}</span>`,
        face.value === ""
          ? null
          : `      <span class="${QUIET} break-words">${escapeText(face.value)}</span>`,
        `    </div>`,
        `    <div class="min-w-0 ${face.look}">`,
        `      <p class="truncate text-8xl leading-none tracking-tight">${escapeText(face.family)}</p>`,
        `      <p class="mt-8 text-2xl leading-9 opacity-70">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />abcdefghijklmnopqrstuvwxyz<br />0123456789 &amp; ? ! @ € %</p>`,
        `    </div>`,
        `  </section>`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    ),
    `  <section data-name="Sizes" class="flex flex-col pt-6">`,
    ...sizes.map((size) => {
      const face = (size.px ?? 0) > 24 ? big : small;
      return [
        `    <div data-name="${escapeAttribute(size.name)}" class="grid grid-cols-[14rem_1fr] items-baseline gap-x-10 py-3">`,
        `      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3"><span class="text-sm font-medium">${escapeText(size.name)}</span><span class="${QUIET}">${escapeText(size.px === null ? valueWords(size.value) : pxWords(size.px))}</span>${size.value === "" ? "" : appLines(input, `--text-${size.name}`).join("")}</div>`,
        `      <p class="truncate ${face.look} text-${size.name}">${escapeText(face.family)}</p>`,
        `    </div>`,
      ].join("\n");
    }),
    `  </section>`,
  ].join("\n");
  return page(input, PAGES[1]!, { note: "", body });
};

const spacingPage = (input: Read): string => {
  const lengths = designLengths(input.theme);
  const stated = input.tokens.filter(
    (token) =>
      token.kind === "length" &&
      !token.name.includes("--", 2) &&
      (/^--spacing-[\w.]+$/u.test(token.name) ||
        /(?:^--|-)(?:space|gap|gutter)(?:-|$)/u.test(token.name)),
  );
  // Each step as a square of its own size, standing on one line from the least to the most: the
  // scale is seen as a scale, at the size it draws.
  const square = (name: string, measure: string, look: string, app: ReadonlyArray<string> = []) =>
    [
      `    <figure data-name="${escapeAttribute(name)}" class="flex min-w-0 flex-col justify-end gap-4">`,
      `      <div class="shrink-0 rounded-[3px] ${input.mark} ${look}"></div>`,
      `      <figcaption class="relative flex min-w-0 flex-col gap-0.5"><span class="text-base font-medium">${escapeText(name)}</span><span class="${MEASURE}">${escapeText(measure)}</span>${hanging(app).join("")}</figcaption>`,
      `    </figure>`,
    ].join("\n");
  const body = [
    `  <section data-name="Spacing" class="mt-14 flex flex-wrap items-end gap-x-4 gap-y-16">`,
    ...stated.map((token) => {
      const px = lengths.px(token.value);
      return square(
        bareOf(token.name, "spacing"),
        px === null ? valueWords(token.value) : pxWords(px),
        classOf("size", token.name, "spacing"),
        appLines(input, token.name),
      );
    }),
    ...(resets(input.theme, "spacing") ? [] : SPACING_STEPS).map((step) =>
      square(String(step), pxWords(step * lengths.step), `size-${String(step)}`),
    ),
    `  </section>`,
  ].join("\n");
  return page(input, PAGES[2]!, { note: "", body });
};

const tile = (name: string, measure: string, drawn: string, app: ReadonlyArray<string> = []) =>
  [
    `    <figure data-name="${escapeAttribute(name)}" class="flex min-w-0 flex-col gap-3">`,
    `      ${drawn}`,
    `      <figcaption class="relative flex min-w-0 flex-col gap-0.5"><span class="truncate text-sm font-medium">${escapeText(name)}</span>${measure === "" ? "" : `<span class="truncate ${QUIET}">${escapeText(measure)}</span>`}${hanging(app).join("")}</figcaption>`,
    `    </figure>`,
  ].join("\n");

const cornersPage = (input: Read): string => {
  const lengths = designLengths(input.theme);
  const stated = input.tokens.filter(
    (token) =>
      !token.name.includes("--", 2) &&
      token.kind === "length" &&
      (/^--radius(?:-[\w.]+)?$/u.test(token.name) ||
        /(?:^--|-)(?:radius|corner|rounded)(?:-|$)/u.test(token.name)),
  );
  const shape = "h-32 border border-current/25 bg-current/5";
  const corners = [
    ...stated.map((token) => ({
      name: token.name === "--radius" ? "radius" : bareOf(token.name, "radius"),
      measure: (() => {
        const px = lengths.px(token.value);
        return px === null ? valueWords(token.value) : pxWords(px);
      })(),
      look:
        token.name === "--radius"
          ? "rounded-[var(--radius)]"
          : classOf("rounded", token.name, "radius"),
      app: appLines(input, token.name),
    })),
    ...(resets(input.theme, "radius") ? [] : RADIUS_SCALE)
      .filter(([name]) => !stated.some((token) => token.name === `--radius-${name}`))
      .map(([name, rem]) => ({
        name,
        measure: pxWords(rem * lengths.root),
        look: `rounded-${name}`,
        app: [],
      })),
    { name: "full", measure: "", look: "rounded-full", app: [] },
  ];
  const body = [
    `  <section data-name="Corners" class="mt-12 grid grid-cols-4 gap-x-6 gap-y-10">`,
    ...corners.map((corner) =>
      tile(corner.name, corner.measure, `<div class="${shape} ${corner.look}"></div>`, corner.app),
    ),
    `  </section>`,
  ].join("\n");
  return page(input, PAGES[3]!, { note: "", body });
};

const shadowsPage = (input: Read): string => {
  const stated = input.tokens.filter(
    (token) => !token.name.includes("--", 2) && /^--shadow-[\w.]+$/u.test(token.name),
  );
  const shadows = [
    ...stated.map((token) => ({
      name: token.name.slice(9),
      look: `shadow-${token.name.slice(9)}`,
      app: appLines(input, token.name),
    })),
    ...(resets(input.theme, "shadow") ? [] : SHADOW_SCALE)
      .filter((name) => !stated.some((token) => token.name === `--shadow-${name}`))
      .map((name) => ({ name, look: `shadow-${name}`, app: [] as ReadonlyArray<string> })),
  ];
  const body = [
    `  <section data-name="Shadows" class="mt-12 grid grid-cols-3 gap-x-8 gap-y-12">`,
    ...shadows.map((shadow) =>
      tile(
        shadow.name,
        "",
        `<div class="h-32 rounded-xl ${input.raised} ${shadow.look}"></div>`,
        shadow.app,
      ),
    ),
    `  </section>`,
  ].join("\n");
  return page(input, PAGES[4]!, { note: "", body });
};

// ── Components and their states ────────────────────────────────────────────────────────────────

/**
 * The states a class alone makes an element show, with nothing happening to it: a page holds an
 * element in one with `data-force` on it or around it (`FORCED_VARIANTS`), and a component is drawn
 * in each one its own classes speak of.
 */
const FORCED_STATES: ReadonlyArray<{
  readonly id: string;
  readonly word: string;
  readonly uses: RegExp;
}> = [
  { id: "hover", word: "Hover", uses: /(?:[\s"':]|group-|peer-)hover:/u },
  { id: "active", word: "Pressed", uses: /(?:[\s"':]|group-|peer-)active:/u },
  { id: "focus", word: "Focus", uses: /(?:[\s"':]|group-|peer-)focus(?:-visible|-within)?:/u },
  { id: "disabled", word: "Disabled", uses: /(?:[\s"':]|group-|peer-)disabled:/u },
];

/** The attribute that holds what stands in it in a state: `data-force="hover"`. */
export const FORCE_ATTRIBUTE = "data-force";

const forcedSelector = (state: string, pseudo: ReadonlyArray<string>) =>
  `&:is(${[...pseudo, `[${FORCE_ATTRIBUTE}~="${state}"]`, `[${FORCE_ATTRIBUTE}~="${state}"] *`].join(", ")})`;

/**
 * Tailwind's own state variants, said again so they also hold under `data-force`: what a page that
 * shows states adds to its styles. A page without `data-force` never carries them.
 */
export const FORCED_VARIANTS = [
  `@custom-variant hover (${forcedSelector("hover", [":hover"])});`,
  `@custom-variant active (${forcedSelector("active", [":active"])});`,
  `@custom-variant focus (${forcedSelector("focus", [":focus"])});`,
  `@custom-variant focus-visible (${forcedSelector("focus", [":focus-visible"])});`,
  `@custom-variant focus-within (${forcedSelector("focus", [":focus-within"])});`,
  `@custom-variant disabled (${forcedSelector("disabled", [":disabled"])});`,
].join("\n");

/** Words longer than anyone planned for: what a text of a component is tried with. */
const LONG_WORDS = "A much longer label than anyone planned for when this was drawn";
const LONG_NUMBER = "1234567.89";

/** How many rows a component's every choice against every other may make before each stands alone. */
const CROSSED_ROWS = 12;

interface PartRow {
  /** What the row is called: its choices that are no default; "Default" for none. */
  readonly words: string;
  readonly set: ReadonlyArray<readonly [prop: string, value: string]>;
}

/**
 * A component's rows: every choice of each prop against every choice of the others while that
 * stays a sheet (`CROSSED_ROWS`), else each choice alone beside the defaults.
 */
const rowsOf = (part: DesignPart): ReadonlyArray<PartRow> => {
  const choosing = part.props.filter((prop) => prop.choices !== null);
  const named = (set: PartRow["set"]): PartRow => ({
    words:
      set
        .filter(
          ([prop, value]) => part.props.find((each) => each.name === prop)?.fallback !== value,
        )
        .map(([, value]) => value)
        .join(" · ") || "Default",
    set,
  });
  const crossed = choosing.reduce((count, prop) => count * prop.choices!.length, 1);
  if (crossed <= CROSSED_ROWS)
    return choosing
      .reduce<ReadonlyArray<PartRow["set"]>>(
        (rows, prop) =>
          rows.flatMap((row) =>
            prop.choices!.map((value) => [...row, [prop.name, value] as const]),
          ),
        [[]],
      )
      .map(named);
  return [
    named([]),
    ...choosing.flatMap((prop) =>
      prop.choices!.slice(1).map((value) => named([[prop.name, value] as const])),
    ),
  ];
};

/** One use of a component, its props set as given; `words` fill its default place. */
const instanceOf = (part: DesignPart, set: PartRow["set"], words: string | null = null) =>
  `<x-${part.name}${set.map(([prop, value]) => ` ${prop}="${escapeAttribute(value)}"`).join("")}>${words === null ? "" : escapeText(words)}</x-${part.name}>`;

/** A component with its every text made long: each free prop, and its default place. */
const longOf = (part: DesignPart, set: PartRow["set"]): string | null => {
  const texts = part.props.filter(
    (prop) =>
      prop.choices === null && prop.fallback !== "" && !/^(?:https?:|\/|#|\.)/u.test(prop.fallback),
  );
  const slot = part.slots.includes("");
  if (texts.length === 0 && !slot) return null;
  return instanceOf(
    part,
    [
      ...set,
      ...texts.map(
        (prop) =>
          [prop.name, /^[\d\s.,€$£%-]+$/u.test(prop.fallback) ? LONG_NUMBER : LONG_WORDS] as const,
      ),
    ],
    slot ? LONG_WORDS : null,
  );
};

const isWide = (text: string) => {
  const tree = readScreen(text);
  const root = tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  return root !== undefined && standsWide(root);
};

/** The columns a component is drawn in: at rest, each state its classes speak of, its words long. */
const columnsOf = ({ part, text }: DrawnPart) => [
  { id: "rest", word: "Rest" },
  ...FORCED_STATES.filter((state) => state.uses.test(text)),
  ...(longOf(part, []) === null ? [] : [{ id: "long", word: "Long words" }]),
];

const cellOf = (part: DesignPart, row: PartRow, column: string) =>
  column === "long"
    ? (longOf(part, row.set) ?? "")
    : column === "rest"
      ? instanceOf(part, row.set)
      : `<div ${FORCE_ATTRIBUTE}="${column}" class="contents">${instanceOf(part, row.set)}</div>`;

/** One component, its choices down and its states across; a wide one's states stand under each other. */
const statesSheet = (drawn: DrawnPart): string => {
  const { part } = drawn;
  const rows = rowsOf(part);
  const columns = columnsOf(drawn);
  if (isWide(drawn.text))
    return [
      `  <section data-name="${escapeAttribute(partWords(part.name))}" class="flex flex-col gap-10 pt-10">`,
      ...rows.flatMap((row) =>
        columns.map((column) =>
          [
            `    <figure data-name="${escapeAttribute(`${row.words} · ${column.word}`)}" class="flex min-w-0 flex-col gap-3">`,
            `      <figcaption class="flex items-baseline gap-3"><span class="text-sm font-medium">${escapeText(row.words)}</span><span class="${QUIET}">${escapeText(column.word)}</span></figcaption>`,
            `      <div class="min-w-0">${cellOf(part, row, column.id)}</div>`,
            `    </figure>`,
          ].join("\n"),
        ),
      ),
      `  </section>`,
    ].join("\n");
  const grid = `grid grid-cols-[10rem_repeat(${String(columns.length)},minmax(0,1fr))] items-center gap-x-8`;
  return [
    `  <section data-name="${escapeAttribute(partWords(part.name))}" class="flex flex-col pt-6">`,
    `    <div class="${grid} py-3 ${QUIET}"><span></span>${columns.map((column) => `<span>${escapeText(column.word)}</span>`).join("")}</div>`,
    ...rows.map((row) =>
      [
        `    <div data-name="${escapeAttribute(row.words)}" class="${grid} border-t border-current/15 py-8">`,
        `      <span class="text-sm font-medium">${escapeText(row.words)}</span>`,
        ...columns.map(
          (column) =>
            `      <div class="flex min-w-0 items-center">${cellOf(part, row, column.id)}</div>`,
        ),
        `    </div>`,
      ].join("\n"),
    ),
    `  </section>`,
  ].join("\n");
};

/** The file a component's every state stands in. */
export const statesPageFile = (name: string): string => `${name}-states.html`;

const statesPage = (input: Read, drawn: DrawnPart): string =>
  page(
    input,
    {
      kind: STATES,
      of: drawn.part.name,
      title: `${partWords(drawn.part.name)} states`,
      width: 1440,
    },
    { note: "", body: statesSheet(drawn), style: FORCED_VARIANTS },
  );

/**
 * Every component of the design on one sheet, a component a row: each of its choices at rest, then
 * its default in every state its classes speak of, then its words made long.
 */
const componentsPage = (input: Read): string => {
  const strip = (drawn: DrawnPart) => {
    const { part } = drawn;
    const rows = rowsOf(part);
    const rest = rows[0] ?? { words: "Default", set: [] };
    const cells = [
      ...rows.map((row) => ({ words: row.words, drawn: cellOf(part, row, "rest") })),
      ...columnsOf(drawn)
        .filter((column) => column.id !== "rest")
        .map((column) => ({ words: column.word, drawn: cellOf(part, rest, column.id) })),
    ];
    const wide = isWide(drawn.text);
    return [
      `  <section data-name="${escapeAttribute(partWords(part.name))}" class="grid grid-cols-[12rem_1fr] gap-x-10 border-b border-current/15 py-10">`,
      `    <h2 class="text-sm font-medium">${escapeText(partWords(part.name))}</h2>`,
      `    <div class="${wide ? "flex min-w-0 flex-col gap-8" : "flex min-w-0 flex-wrap items-end gap-x-10 gap-y-8"}">`,
      ...cells.map((cell) =>
        [
          `      <figure data-name="${escapeAttribute(cell.words)}" class="flex min-w-0 ${wide ? "" : "max-w-xs "}flex-col gap-3">`,
          `        <div class="min-w-0">${cell.drawn}</div>`,
          `        <figcaption class="${QUIET}">${escapeText(cell.words)}</figcaption>`,
          `      </figure>`,
        ].join("\n"),
      ),
      `    </div>`,
      `  </section>`,
    ].join("\n");
  };
  return page(
    input,
    PAGES.find((spec) => spec.kind === "components")!,
    {
      note: "",
      // Before the app's components come in, their room stands empty (`TO_COME`).
      body: input.parts.length === 0 ? TO_COME : input.parts.map(strip).join("\n"),
      ...(input.parts.length === 0 ? {} : { style: FORCED_VARIANTS }),
    },
  );
};

const DRAW: Readonly<Record<SystemPageKind, (input: Read) => string>> = {
  colours: coloursPage,
  type: typePage,
  spacing: spacingPage,
  corners: cornersPage,
  shadows: shadowsPage,
  components: componentsPage,
};

/** The system's pages as `theme` draws them now, in the order they stand. */
/** One page as the theme draws it; before the theme says anything, its room only (`TO_COME`). */
const drawPage = (kind: SystemPageKind, input: Read): string =>
  input.unread
    ? page(
        input,
        PAGES.find((spec) => spec.kind === kind)!,
        { note: "", body: TO_COME },
      )
    : DRAW[kind](input);

export const systemPages = (theme: string): ReadonlyArray<SystemPage> => {
  const input = read(theme);
  return PAGES.map(({ kind }) => ({
    kind,
    file: systemPageFile(kind),
    text: drawPage(kind, input),
  }));
};

/** A design's own components as its files hold them, by name. */
const partsIn = (files: ReadonlyMap<string, { readonly text: string }>): ReadonlyArray<DrawnPart> =>
  [...files]
    .filter(([file]) => designFileKind(file) === "part")
    .map(([file, { text }]) => ({ part: readPart(file, text), text }))
    .toSorted((a, b) => a.part.name.localeCompare(b.part.name));

/**
 * What a screen was drawn as by the canvas (a page of the system, or `of` a component's states),
 * and whether it still stands as drawn: a page somebody changed by hand since is theirs, and is
 * never drawn over. Null for any other screen.
 */
export const drawnFrom = (
  text: string,
): {
  readonly kind: SystemPageKind | typeof STATES;
  readonly of: string | null;
  readonly stands: boolean;
} | null => {
  const match = DRAWN.exec(text);
  if (match === null) return null;
  const [kind, of] = match[1]!.split(":");
  if (kind !== STATES && !PAGES.some((spec) => spec.kind === kind)) return null;
  return {
    kind: kind as SystemPageKind | typeof STATES,
    of: of ?? null,
    stands:
      sealOf(
        text
          .replace(SHOWN_IN, "<html>")
          .replace(DRAWN, (meta) => meta.replace(match[2]!, UNSEALED)),
      ) === match[2],
  };
};

/** One component in its every state as a page of the design; null when it has no such component. */
export const everyStatePage = (
  files: ReadonlyMap<string, { readonly text: string }>,
  name: string,
): { readonly file: string; readonly text: string } | null => {
  const parts = partsIn(files);
  const drawn = parts.find((each) => each.part.name === name);
  if (drawn === undefined) return null;
  return {
    file: statesPageFile(name),
    text: statesPage(read(files.get(THEME_FILE)?.text ?? "", parts), drawn),
  };
};

/**
 * The drawn pages among a design's files whose text its theme and its components now draw
 * otherwise: what the canvas writes so they stay true. Pages changed by hand, pages taken away and
 * the states of a component that is gone are left as they are.
 */
export const systemRedraws = (
  files: ReadonlyMap<string, { readonly text: string }>,
  /** Where the app's theme states a variable otherwise now (`themeDifferences`): said on the pages. */
  app: ReadonlyArray<ThemeDifference> = [],
): ReadonlyArray<{ readonly file: string; readonly text: string }> => {
  const standing = [...files].flatMap(([file, { text }]) => {
    const drawn = designFileKind(file) === "screen" ? drawnFrom(text) : null;
    return drawn !== null && drawn.stands ? [{ file, text, drawn }] : [];
  });
  if (standing.length === 0) return [];
  const input = read(files.get(THEME_FILE)?.text ?? "", partsIn(files), app);
  return standing.flatMap(({ file, text, drawn }) => {
    const of = input.parts.find((each) => each.part.name === drawn.of);
    const now =
      drawn.kind !== STATES
        ? drawPage(drawn.kind, input)
        : of === undefined
          ? text
          : statesPage(input, of);
    // The theme a person shows the page in stays as they chose it.
    const shown = now.replace("<html>", SHOWN_IN.exec(text)?.[0] ?? "<html>");
    return shown === text ? [] : [{ file, text: shown }];
  });
};

/** A theme with nothing of its own yet: what the app's variables are brought into. */
const BARE_THEME = `@theme {
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
`;

/** The app's stylesheet as a design's theme: every variable it states, in each theme it states it. */
export const themeFromApp = (css: string): string => {
  const theme = withAppTextStyles(bringInTheme(BARE_THEME, css), css);
  const rule = pageLookRule(pageLookOf(css));
  return rule === "" ? theme : `${theme}${rule}\n`;
};

/**
 * The app's design system, whole from its first write: its theme (the app's stylesheet's
 * variables, their file and what both hold alike recorded) and the pages drawn from it in one row,
 * offered to the project's other designs as their library. `app` null: no stylesheet holds the
 * app's theme; its theme states nothing and its pages stand empty until its Mate reads the app's
 * look into it.
 */
export const systemDesignFiles = (input: {
  readonly name: string;
  readonly app: { readonly file: string; readonly css: string } | null;
  /** When it starts (ms): its pages arrive as one row, in the order the system lists them. */
  readonly at: number;
}): ReadonlyArray<{ readonly file: string; readonly text: string }> => {
  const theme = input.app === null ? BARE_THEME : themeFromApp(input.app.css);
  const pages = systemPages(theme);
  return [
    {
      file: MANIFEST_FILE,
      text: writeManifest(null, {
        ...EMPTY_MANIFEST,
        name: input.name,
        isLibrary: true,
        rows: Object.fromEntries(
          pages.map((page, n) => [
            page.file,
            { at: input.at + (PAGES.find((each) => each.kind === page.kind)?.row ?? 0), n },
          ]),
        ),
        ...(input.app === null
          ? {}
          : { appTheme: input.app.file, appThemeAt: themeAgreed(theme, input.app.css, {}) }),
      }),
    },
    { file: THEME_FILE, text: theme },
    ...pages.map((page) => ({ file: page.file, text: page.text })),
  ];
};
