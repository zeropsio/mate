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

/** One blank screen: nothing in it, so the first thing drawn is the first layer. */
const BLANK_SCREEN = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-page text-ink">
</body>
`;

/**
 * `theme` and `screen` null: a blank one. Every file is new (`base: null`). `library`: the folder
 * of the design it stands on; a blank one then has no theme of its own, its library's comes first.
 */
export function newDesignFiles(input: {
  readonly name: string;
  readonly theme: string | null;
  readonly screen: string | null;
  /** More files it starts with: a project style's components and their code. */
  readonly more?: ReadonlyMap<string, string>;
  readonly library?: string;
  /** False: no page of its own, for what brings its pages in (a Figma or pen.dev file). */
  readonly page?: false;
}): ReadonlyArray<DesignEdit> {
  return [
    ...[...(input.more ?? new Map<string, string>())].map(([file, text]) => ({
      file,
      base: null,
      text,
    })),
    {
      file: MANIFEST_FILE,
      base: null,
      text: writeManifest(null, {
        ...EMPTY_MANIFEST,
        name: designName(input.name),
        library: input.library ?? null,
      }),
    },
    {
      file: THEME_FILE,
      base: null,
      text: input.theme ?? (input.library === undefined ? BLANK_THEME : ""),
    },
    ...(input.page === false
      ? []
      : [{ file: "home.html", base: null, text: input.screen ?? BLANK_SCREEN }]),
  ];
}

/** What the app's design system is called when the person gives it no name. */
export const SYSTEM_NAME = "Design system";

/** The folder the app's design system takes in a working copy: one place, so there is one. */
export const systemDesignPath = (copy: string): string => newDesignPath(copy, SYSTEM_NAME, []);

/** The system's folder as a design beside it names its library. */
export const SYSTEM_FOLDER = systemDesignPath("").slice("design/".length);
