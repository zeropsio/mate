/**
 * The design and the app's code meeting: which of the app's files are components, how a linked
 * component stands against its file in the app, and the asks the composer gets for each step. The
 * Mate does the work; the canvas names the exact files and sees what changed since.
 */
import { textHash } from "@t3tools/shared/design/format";
import type { DesignLink } from "@t3tools/shared/design/model";

/** A file of the app's code that can hold a component: React, Vue, Svelte, Astro. */
const SOURCE_FILE = /\.(?:tsx|jsx|vue|svelte|astro)$/u;
/** A file whose kind is a component already. */
const COMPONENT_KIND = /\.(?:vue|svelte|astro)$/u;
/** Folders an app keeps its components in: what sits there ranks first. */
const KNOWN_FOLDER = /(?:^|\/)(?:components?|ui|widgets|elements|partials)\//u;
/** What is no component of the app's own: built, installed, a test, a story, an index. */
const NOT_OWN =
  /(?:^|\/)(?:node_modules|dist|build|out|\.next|\.nuxt|\.svelte-kit|coverage|vendor)\/|\.(?:test|spec|stories|story)\.[a-z]+$|(?:^|\/)index\.[a-z]+$/u;
/** A page, a route or a layout: a screen of the app, never one of its components. */
const PAGE_OR_ROUTE =
  /(?:^|\/)(?:pages|routes|layouts?|views)\/|(?:^|\/)(?:\+?(?:page|layout|error|loading|template|not-found|route|default|server)|_app|_document|App|main|root)\.[a-z]+$/u;
/** A component's file name starts with a capital: `Button.tsx`, `PlanCard.jsx`. */
const CAPITALISED = /(?:^|\/)[A-Z][^/]*$/u;

/** The kinds of files looked for, in the person's words, for when none is found. */
export const COMPONENT_KINDS_WORDS =
  ".tsx, .jsx, .vue, .svelte and .astro files that are components, leaving out pages, routes, layouts, tests and stories";

/** A line that exports a function, class or value: half of what makes a file a component. */
export const EXPORT_LINE = String.raw`^\s*export\s+(default\s+)?(async\s+)?(function|class|const)\b`;
/**
 * A line that returns markup, or opens a return whose markup stands below it: the other half. A
 * few per file, so a search's 500 lines reach many files.
 */
export const MARKUP_LINE = String.raw`(return|=>)\s*(\(\s*$|\(?\s*<[A-Za-z])`;
/** An import of the app's own files (relative or by an alias): who uses a component. */
export const IMPORT_LINE = String.raw`from\s+["'](\.|@/|~/|#|\$lib)[^"']*["']`;

export interface AppComponent {
  readonly file: string;
  /** In one of the folders an app keeps its components in. */
  readonly known: boolean;
  /** How many files import it. */
  readonly uses: number;
}

const baseOf = (file: string) => file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/u, "");

/**
 * The app's components among the files of its code, decided by each file: a Vue, Svelte or Astro
 * file, a capitalised name, or a file that both exports and returns markup; pages, routes, layouts,
 * tests and stories left out. Ranked: what sits in a component folder first, then what more files
 * import, then by path.
 */
export function appComponents(input: {
  readonly paths: ReadonlyArray<string>;
  /** Files with a line that exports (`EXPORT_LINE`). */
  readonly exporting: ReadonlySet<string>;
  /** Files with a line that returns markup (`MARKUP_LINE`). */
  readonly markup: ReadonlySet<string>;
  /** Each import line found (`IMPORT_LINE`) and the file it stands in. */
  readonly imports: ReadonlyArray<{ readonly path: string; readonly line: string }>;
}): ReadonlyArray<AppComponent> {
  const files = [...new Set(input.paths)].filter(
    (file) =>
      SOURCE_FILE.test(file) &&
      !NOT_OWN.test(file) &&
      !PAGE_OR_ROUTE.test(file) &&
      (COMPONENT_KIND.test(file) ||
        CAPITALISED.test(file) ||
        (input.exporting.has(file) && input.markup.has(file))),
  );
  // Who imports what, by the last segment of each import's source: `@/ui/button` names `button`.
  const importers = new Map<string, Set<string>>();
  for (const { path, line } of input.imports) {
    for (const match of line.matchAll(/from\s+["']([^"']+)["']/gu)) {
      const source = match[1]!;
      const name = baseOf(source.replace(/\/+$/u, ""));
      const set = importers.get(name) ?? new Set<string>();
      set.add(path);
      importers.set(name, set);
    }
  }
  return files
    .map((file) => ({
      file,
      known: KNOWN_FOLDER.test(file),
      uses: [...(importers.get(baseOf(file)) ?? [])].filter((path) => path !== file).length,
    }))
    .toSorted(
      (a, b) =>
        Number(b.known) - Number(a.known) || b.uses - a.uses || a.file.localeCompare(b.file),
    );
}

/** What a person named, a file or a folder of the app, among its code's files. */
export function namedFiles(paths: ReadonlyArray<string>, named: string): ReadonlyArray<string> {
  const wanted = named.trim().replace(/^\.?\/+|\/+$/gu, "");
  if (wanted === "") return [];
  const exact = paths.filter((path) => path === wanted || path.endsWith(`/${wanted}`));
  if (exact.length > 0) return exact;
  return paths.filter(
    (path) =>
      (path.startsWith(`${wanted}/`) || path.includes(`/${wanted}/`)) &&
      SOURCE_FILE.test(path) &&
      !NOT_OWN.test(path),
  );
}

/** The design's name for an app's component: `PlanCard.vue` and `plan_card.tsx` are `plan-card`. */
export function componentNameOf(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/u, "");
  return base
    .replace(/([a-z0-9])([A-Z])/gu, "$1-$2")
    .replace(/[^A-Za-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .toLowerCase();
}

/** How a linked component stands against its file in the app. */
export type LinkState =
  /** The app's file is not read yet. */
  | "reading"
  /** Just linked: the canvas has not seen both sides together yet. */
  | "unseen"
  | "in-step"
  | "app-changed"
  | "part-changed"
  | "both-changed"
  /** The app's file is gone or cannot be read whole. */
  | "app-gone"
  /** The design's component is gone. */
  | "part-gone";

/**
 * `partText` undefined: the design has no such component; `appText` undefined: not read yet, null:
 * the app has no such file it can read.
 */
export function linkState(
  link: DesignLink,
  partText: string | undefined,
  appText: string | null | undefined,
): LinkState {
  if (partText === undefined) return "part-gone";
  if (appText === undefined) return "reading";
  if (appText === null) return "app-gone";
  if (link.at === null) return "unseen";
  const part = textHash(partText) !== link.at.part;
  const app = textHash(appText) !== link.at.app;
  return part && app ? "both-changed" : app ? "app-changed" : part ? "part-changed" : "in-step";
}

/** Both sides as they stand now: what a link's `at` records once they are seen in step. */
export const linkAt = (partText: string, appText: string) => ({
  part: textHash(partText),
  app: textHash(appText),
});
