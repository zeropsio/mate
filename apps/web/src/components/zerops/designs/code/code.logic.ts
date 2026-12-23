/**
 * The design and the app's code meeting: which of the app's files are components, how a linked
 * component stands against its file in the app, and the asks the composer gets for each step. The
 * Mate does the work; the canvas names the exact files and sees what changed since.
 */
import { textHash } from "@t3tools/shared/design/format";
import type { DesignLink } from "@t3tools/shared/design/model";

/** A file that can hold one component, by its kind: React, Vue, Svelte, Astro or plain markup. */
const COMPONENT_FILE = /\.(?:tsx|jsx|vue|svelte|astro|html)$/u;
/** Folders an app keeps its components in. */
const COMPONENT_FOLDER = /(?:^|\/)(?:components?|ui|widgets|elements|partials)\//u;
/** What is no component of the app's own: built, installed, a test, a story, an index. */
const NOT_OWN =
  /(?:^|\/)(?:node_modules|dist|build|\.next|\.nuxt|\.svelte-kit|coverage|vendor)\/|\.(?:test|spec|stories|story)\.[a-z]+$|(?:^|\/)index\.[a-z]+$/u;

/** The app's component files among the paths of its code, in path order. */
export function componentCandidates(paths: ReadonlyArray<string>): ReadonlyArray<string> {
  return [
    ...new Set(
      paths.filter(
        (path) => COMPONENT_FILE.test(path) && COMPONENT_FOLDER.test(path) && !NOT_OWN.test(path),
      ),
    ),
  ].toSorted((a, b) => a.localeCompare(b));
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

const LINK_DONE = (part: string) =>
  `Then delete "at" from "${part}" in design.json's "links", so the canvas sees them in step again.`;

/** The app's components brought in as the design's, each linked to its file and checked beside it. */
export function bringInAsk(input: {
  readonly design: string;
  readonly files: ReadonlyArray<string>;
}): string {
  const { design, files } = input;
  return [
    `Bring these components of the app into the design in ${design}: ${files.join(", ")}.`,
    "Read each and write it as parts/<name>.html, named after it: its props as the template's attributes",
    "(a | b for a choice, the first its default), its children as <slot>, styled with theme.css's variables;",
    "a colour or font of the app's that the theme lacks goes into theme.css first.",
    `Link each in design.json's "links": "parts/<name>.html": { "app": "<its file>" }.`,
    'Add to "live" a page of the app that shows it:',
    '{ "id": "app-<name>", "service": "<service>", "path": "<path>", "screen": "parts/<name>.html" }.',
    `Look at that page and at /api/mate/design/screen?design=${design}&screen=parts/<name>.html`,
    "with zerops_browser, and change the part until they match.",
  ].join(" ");
}

/** The app's file changed since they matched: the design's component follows it. */
export function bringChangeAsk(input: {
  readonly design: string;
  readonly part: string;
  readonly name: string;
  readonly app: string;
}): string {
  return [
    `${input.app} changed in the app since the design's ${input.name} (${input.design}/${input.part}) matched it.`,
    `Read it and change ${input.part} to match, keeping its name and props.`,
    LINK_DONE(input.part),
  ].join(" ");
}

/** The design's component changed since they matched: the app's file follows it. */
export function buildChangeAsk(input: {
  readonly design: string;
  readonly part: string;
  readonly name: string;
  readonly app: string;
}): string {
  return [
    `The design's ${input.name} (${input.design}/${input.part}) changed since ${input.app} matched it.`,
    `Change ${input.app} to match, with the app's own components and variables, keeping its name and what it exports.`,
    LINK_DONE(input.part),
  ].join(" ");
}
