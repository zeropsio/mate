/**
 * A new design's first files: `design.json` with its name, `theme.css` and one screen, written in
 * one write that refuses if any of them stands already. Or, from words, the ask the composer gets.
 */
import type { DesignEdit } from "../source";
import {
  EMPTY_MANIFEST,
  MANIFEST_FILE,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";

/** A design's name when the person gives none. */
const UNTITLED = "Untitled";

/** The folder a new design takes in a working copy: its name in lower case, one not taken. */
export function newDesignPath(copy: string, name: string, taken: ReadonlyArray<string>): string {
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || UNTITLED.toLowerCase();
  const root = copy === "" ? "design/" : `${copy.replace(/\/+$/, "")}/design/`;
  for (let n = 1; ; n += 1) {
    const path = `${root}${n === 1 ? slug : `${slug}-${String(n)}`}`;
    if (!taken.includes(path)) return path;
  }
}

export const designName = (name: string): string => name.trim() || UNTITLED;

const BLANK_THEME = `@theme {
  --color-page: oklch(0.99 0 0);
  --color-ink: oklch(0.21 0.01 260);
  --color-brand: oklch(0.55 0.17 255);
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-page: oklch(0.18 0.01 260);
  --color-ink: oklch(0.95 0.005 260);
}
`;

const BLANK_SCREEN = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-page text-ink">
  <main class="mx-auto max-w-5xl p-12"></main>
</body>
`;

/** `theme` and `screen` null: a blank one. Every file is new (`base: null`). */
export function newDesignFiles(input: {
  readonly name: string;
  readonly theme: string | null;
  readonly screen: string | null;
}): ReadonlyArray<DesignEdit> {
  return [
    {
      file: MANIFEST_FILE,
      base: null,
      text: writeManifest(null, { ...EMPTY_MANIFEST, name: designName(input.name) }),
    },
    { file: THEME_FILE, base: null, text: input.theme ?? BLANK_THEME },
    { file: "home.html", base: null, text: input.screen ?? BLANK_SCREEN },
  ];
}

/** What the composer gets for a design from words: the person says what it shows, then sends. */
export function askForDesign(input: {
  readonly path: string;
  readonly name: string;
  readonly guide: string | null;
}): string {
  const read = input.guide === null ? "" : ` Read ${input.guide} first.`;
  return `Draw a new design, ${designName(input.name)}, in ${input.path}.${read} It shows `;
}
