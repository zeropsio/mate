/**
 * What was changed between two states of a design, in the few words a row of its history has room
 * for: the sentence written, the part added, whose look, two colours. Read from the files
 * themselves, so it says what stands different and never what was tried in between.
 */
import { countWords, listWords } from "../listWords.ts";
import { designFileKind, readManifest } from "./format.ts";
import type { ScreenTree } from "./model.ts";
import { fileWords } from "./naming.ts";
import { readTokens } from "./tokens.ts";
import { followNodes, readScreen } from "./tree.ts";

/** Things named one by one; more are counted, or only said to be more. */
const SAID = 3;

const short = (words: string) => {
  const line = words.replace(/\s+/gu, " ").trim();
  return line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line;
};

interface Changed {
  readonly texts: string[];
  readonly added: string[];
  readonly deleted: string[];
  readonly looks: string[];
  moved: boolean;
}

/** What differs between two states of one page, by element. */
function comparePages(was: ScreenTree, now: ScreenTree, changed: Changed) {
  const followed = followNodes(was, now, [...was.nodes.keys()]);
  const from = new Map([...followed].map(([before, after]) => [after, before]));
  for (const node of now.nodes.values()) {
    if (node.id === now.body) continue;
    const before = was.nodes.get(from.get(node.id) ?? "");
    if (before === undefined) {
      if (from.has(node.parent!)) changed.added.push(node.label);
      continue;
    }
    if (node.typable && node.label !== before.label) changed.texts.push(node.text ?? node.label);
    const looks = [...new Set([...node.attributes.keys(), ...before.attributes.keys()])];
    if (looks.some((name) => node.attributes.get(name) !== before.attributes.get(name)))
      changed.looks.push(node.label);
  }
  for (const node of was.nodes.values()) {
    if (!followed.has(node.id) && followed.has(node.parent ?? "")) changed.deleted.push(node.label);
    const stands = node.children.flatMap((child) => followed.get(child) ?? []);
    const order = now.nodes
      .get(followed.get(node.id) ?? "")
      ?.children.filter((child) => stands.includes(child));
    if (order !== undefined && order.join() !== stands.filter((one) => order.includes(one)).join())
      changed.moved = true;
  }
}

/** The variables that differ, by what they are. */
function variableWords(was: string, now: string): ReadonlyArray<string> {
  const read = (css: string) =>
    new Map(readTokens(css).tokens.map((token) => [token.name, token] as const));
  const [before, after] = [read(was), read(now)];
  const changed = [...new Set([...before.keys(), ...after.keys()])].flatMap((name) => {
    const [one, two] = [before.get(name), after.get(name)];
    const same =
      one?.value === two?.value && JSON.stringify(one?.themes) === JSON.stringify(two?.themes);
    return same ? [] : [(two ?? one)!.kind];
  });
  const count = (kinds: ReadonlyArray<string>) =>
    changed.filter((kind) => kinds.includes(kind)).length;
  const [colours, fonts] = [count(["color"]), count(["font"])];
  const others = changed.length - colours - fonts;
  return [
    ...(colours > 0 ? [countWords(colours, "colour")] : []),
    ...(fonts > 0 ? [countWords(fonts, "font")] : []),
    ...(others > 0 ? [countWords(others, "variable")] : []),
  ];
}

/**
 * Of `files`, by their texts before and after; null where nothing a person would name differs.
 * `names`: what its screens were called then, by file.
 */
export function changeWords(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  files: ReadonlyArray<string>,
  names: Readonly<Record<string, string>> = {},
): string | null {
  const changed: Changed = { texts: [], added: [], deleted: [], looks: [], moved: false };
  const title = (file: string, text: string) =>
    names[file] ?? (readScreen(text).head.title || fileWords(file));
  const theme: string[] = [];
  let pictures = 0;
  let notes = false;
  let places = false;
  for (const file of files) {
    const [was, now] = [before.get(file), after.get(file)];
    const kind = designFileKind(file);
    if (kind === "asset") pictures++;
    else if (kind === "theme") theme.push(...variableWords(was ?? "", now ?? ""));
    else if (kind === "manifest") {
      const [one, two] = [readManifest(was ?? null), readManifest(now ?? null)];
      notes ||= JSON.stringify(one.notes) !== JSON.stringify(two.notes);
      places = true;
    } else if (kind !== "screen" && kind !== "part") continue;
    else if (was !== undefined && now !== undefined)
      comparePages(readScreen(was), readScreen(now), changed);
    else if (now !== undefined) changed.added.push(title(file, now));
    else if (was !== undefined) changed.deleted.push(title(file, was));
  }
  const { texts, added, deleted, looks, moved } = changed;
  const words = [
    ...(texts.length === 1 ? [`“${short(texts[0]!)}”`] : []),
    ...(texts.length > 1 ? [countWords(texts.length, "text")] : []),
    ...(added.length === 1 ? [`${short(added[0]!)} added`] : []),
    ...(added.length > 1 ? [`${String(added.length)} parts added`] : []),
    ...(deleted.length === 1 ? [`${short(deleted[0]!)} deleted`] : []),
    ...(deleted.length > 1 ? [`${String(deleted.length)} parts deleted`] : []),
    ...(looks.length === 1 ? [`look of ${short(looks[0]!)}`] : []),
    ...(looks.length > 1 ? [`look of ${String(looks.length)} parts`] : []),
    ...(moved ? ["order"] : []),
    ...theme,
    ...(pictures > 0 ? [countWords(pictures, "picture")] : []),
    ...(notes ? ["notes"] : []),
  ];
  if (words.length === 0 && places) words.push("places");
  if (words.length === 0) return null;
  const said = listWords(
    words.length > SAID ? [...words.slice(0, SAID - 1), "more"] : words.slice(0, SAID),
  );
  return said.charAt(0).toUpperCase() + said.slice(1);
}
