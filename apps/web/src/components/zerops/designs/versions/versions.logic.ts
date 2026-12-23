/**
 * Versions of a screen: other drawings of the same screen, each its own file beside it, so every
 * coding agent can draw them with its own file tools and several subagents can draw at once
 * without touching one file twice. `home.v2.html`, `home.v3.html`… are versions of `home.html`,
 * which counts as the first. They stand in one row under their screen; keeping one replaces the
 * screen with it, keeping several makes them screens of their own.
 */
import { versionOfFile, type VersionSet } from "@t3tools/shared/design/format";
import type { SubagentModel } from "./versionModels";
import { listWords } from "@t3tools/shared/listWords";

/** The most versions one ask draws, and the least. */
export const MOST_VERSIONS = 6;
export const LEAST_VERSIONS = 2;

/** What makes the versions of one ask differ. */
export type VersionKind = "layout" | "style" | "surprise";

/** The set a screen belongs to, as its screen or as one of its versions. */
export function setOf(sets: ReadonlyArray<VersionSet>, file: string): VersionSet | null {
  return sets.find((set) => set.members.includes(file)) ?? null;
}

/** The files the next `count` versions of a screen take: after the highest number standing. */
export function nextVersionFiles(
  base: string,
  screens: ReadonlyArray<string>,
  count: number,
): ReadonlyArray<string> {
  const stem = base.replace(/\.html?$/iu, "");
  const ext = /\.htm$/iu.test(base) ? "htm" : "html";
  let highest = 1;
  for (const file of screens) {
    const version = versionOfFile(file);
    if (version?.base === base) highest = Math.max(highest, version.n);
  }
  return Array.from(
    { length: count },
    (_, index) => `${stem}.v${String(highest + index + 1)}.${ext}`,
  );
}

export interface KeptFile {
  readonly file: string;
  readonly text: string | null;
}

/** The `<title>` a screen's text says. */
const TITLE = /<title>([\s\S]*?)<\/title>/iu;

/**
 * Keeping one version: it becomes the screen, under the screen's own title, and every other
 * version goes. Keeping the screen itself takes every version away.
 */
export function keepOne(
  set: VersionSet,
  kept: string,
  textOf: (file: string) => string | null,
): ReadonlyArray<KeptFile> {
  const gone = set.members.slice(1).map((file) => ({ file, text: null }));
  if (kept === set.base) return gone;
  const text = textOf(kept);
  const baseText = textOf(set.base);
  if (text === null) return [];
  const title = baseText === null ? null : (TITLE.exec(baseText)?.[1] ?? null);
  const retitled =
    title === null || !TITLE.test(text)
      ? text
      : text.replace(TITLE, () => `<title>${title}</title>`);
  return [{ file: set.base, text: retitled }, ...gone];
}

/**
 * Keeping several: each kept version becomes a screen of its own (`home.v3.html` is `home-3.html`,
 * or the next free number), the screen stays, and the versions not kept go.
 */
export function keepSeveral(
  set: VersionSet,
  kept: ReadonlyArray<string>,
  screens: ReadonlyArray<string>,
  textOf: (file: string) => string | null,
): ReadonlyArray<KeptFile> {
  const taken = new Set(screens);
  const changes: KeptFile[] = [];
  for (const file of set.members.slice(1)) {
    changes.push({ file, text: null });
    if (!kept.includes(file)) continue;
    const text = textOf(file);
    const version = versionOfFile(file);
    if (text === null || !version) continue;
    const stem = version.base.replace(/\.html?$/iu, "");
    let n = version.n;
    while (taken.has(`${stem}-${String(n)}.html`)) n += 1;
    const name = `${stem}-${String(n)}.html`;
    taken.add(name);
    changes.push({ file: name, text });
  }
  return changes;
}

/** The kinds as a person picks them, and what each asks of the Mate. */
export const VERSION_KINDS: ReadonlyArray<{
  readonly kind: VersionKind;
  readonly name: string;
  readonly differ: string;
}> = [
  {
    kind: "layout",
    name: "Layout",
    differ: "each a different layout: the same words and style, arranged another way",
  },
  {
    kind: "style",
    name: "Style",
    differ:
      "each a different style: the same layout and words in another look (type, colour, density, surfaces)",
  },
  {
    kind: "surprise",
    name: "Surprise me",
    differ: "each a bold idea of its own, unlike the others and unlike what stands",
  },
];

const differOf = (kind: VersionKind) => VERSION_KINDS.find((entry) => entry.kind === kind)!.differ;

const HOW =
  "Start one subagent per version so they draw at the same time; without subagents, draw them one after another.";
/** The model each version's subagent starts on, where the person picked one; null keeps this one. */
function modelsWords(
  files: ReadonlyArray<string>,
  models: ReadonlyArray<SubagentModel | null> | undefined,
): ReadonlyArray<string> {
  const picked = files.flatMap((file, index) => {
    const model = models?.[index];
    return model ? [`${file} on ${model.name} (model "${model.id}")`] : [];
  });
  return picked.length === 0
    ? []
    : [`Start the subagent for ${listWords(picked)}; any other on this conversation's model.`];
}

/** What the composer gets for versions of a screen: the person reads it, may change it, and sends. */
export function versionsOfScreen(input: {
  readonly title: string;
  readonly file: string;
  readonly kind: VersionKind;
  readonly files: ReadonlyArray<string>;
  /** Per version, in `files`' order: the model its subagent starts on; null or missing: this one. */
  readonly models?: ReadonlyArray<SubagentModel | null>;
}): string {
  return [
    `Draw ${String(input.files.length)} versions of ${input.title} (${input.file}), ${differOf(input.kind)}.`,
    `Write each as its own file beside it: ${listWords(input.files)}, titled "${input.title} · " and its idea in two or three words.`,
    HOW,
    ...modelsWords(input.files, input.models),
    `Leave ${input.file} as it is.`,
  ].join(" ");
}

/**
 * What the composer gets for versions of a whole ask: the way to draw them first, the person's
 * words after it.
 */
export function versionsOfAsk(input: {
  readonly count: number;
  readonly kind: VersionKind;
  /** Per version after the first: the model its subagent starts on; null or missing: this one. */
  readonly models?: ReadonlyArray<SubagentModel | null>;
}): string {
  const others = Array.from({ length: input.count - 1 }, (_, i) => `<name>.v${String(i + 2)}.html`);
  return [
    `Draw this in ${String(input.count)} versions, ${differOf(input.kind)}.`,
    `The first is the screen, <name>.html; the others stand beside it as ${listWords(others)}, each titled with the screen's name, " · " and its idea in two or three words.`,
    HOW,
    ...modelsWords(others, input.models),
    "What to draw: ",
  ].join(" ");
}

/**
 * What the composer gets to have several agents draw one ask at once, a screen each: each writes
 * only its own file, so none waits on another and no file is written twice.
 */
export function screensSplitAsk(): string {
  return [
    "Draw this with one subagent per screen, each writing only its own screen's file, so they draw at the same time; without subagents, draw them one after another.",
    "Write theme.css and any shared components first, before they start.",
    "What to draw: ",
  ].join(" ");
}
