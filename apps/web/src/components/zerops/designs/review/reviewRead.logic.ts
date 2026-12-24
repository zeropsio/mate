/**
 * What the canvas knows of a note's place, from two sources it does not own: the change's Mate's
 * own browser, which reads a page (where it ended, its elements' boxes), and the change's own diff,
 * where an element's words stand among the lines it adds or removes. Each answer is a fact or is
 * not said: an element only where the browser read the very page the note is on, "not in this
 * change" only where every line of the change was read.
 */
import type { DesignPageElement, DesignPageRead, EnvironmentId } from "@t3tools/contracts";
import { boxAt } from "@t3tools/shared/design/io/elementBoxes";

import type { ReviewSideName } from "./reviewPages.logic";

/** Who reads the change's pages: its Mate, one too old to, or nobody reachable. */
export type PageReader =
  | { readonly kind: "reads"; readonly environmentId: EnvironmentId }
  | { readonly kind: "older" }
  | { readonly kind: "none" };

/** One page to read, at a width; `whole` with its picture. */
export interface PageAsk {
  readonly url: string;
  readonly width: number;
  readonly whole?: true;
}

export const pageAskKey = (ask: PageAsk): string =>
  `${ask.whole === true ? "whole" : "parts"} ${String(ask.width)} ${ask.url}`;

/** A page's read as it stands: under way, read (or refused, said), or failed to arrive. */
export type PageReadState =
  | { readonly kind: "reading" }
  | {
      readonly kind: "read";
      readonly read: DesignPageRead;
      /** The whole page's picture as an address an image shows; none where none was asked. */
      readonly picture: string | null;
    }
  | { readonly kind: "failed"; readonly words: string };

/** How a page stands for the Mate's browser, which is signed in to nothing. */
export type PageStanding =
  /** It read the very page asked for: its elements are known. */
  | { readonly kind: "page"; readonly elements: ReadonlyArray<DesignPageElement> }
  /** The app sent it elsewhere: to its sign-in, or to another page. */
  | { readonly kind: "elsewhere"; readonly signIn: boolean; readonly path: string }
  | { readonly kind: "unread" };

const SIGN_IN = /(^|[/_.-])(log-?in|sign-?in|sign_in|auth|sso|oauth|session)s?([/_.-]|$)/iu;

const placeOf = (url: string) => {
  const parsed = URL.parse(url);
  return parsed === null
    ? null
    : { origin: parsed.origin, path: parsed.pathname.replace(/\/+$/u, "") || "/" };
};

export function pageStanding(asked: string, read: DesignPageRead | undefined): PageStanding {
  if (read === undefined || read._tag !== "read") return { kind: "unread" };
  const want = placeOf(asked);
  const ended = placeOf(read.at);
  if (want === null || ended === null) return { kind: "unread" };
  if (want.origin === ended.origin && want.path === ended.path)
    return { kind: "page", elements: read.elements };
  const parsed = URL.parse(read.at);
  return {
    kind: "elsewhere",
    // Another host (an identity provider) or a path that names a sign-in.
    signIn: want.origin !== ended.origin || SIGN_IN.test(ended.path),
    path: `${ended.path}${parsed?.search ?? ""}`,
  };
}

/** The element under a point of a page the browser read; none where it read another page. */
export function elementAt(
  standing: PageStanding,
  point: { readonly x: number; readonly y: number },
): DesignPageElement | null {
  return standing.kind === "page" ? boxAt(standing.elements, point) : null;
}

/** One line of a change's diff: on which side it stands, its number there and its words. */
interface DiffLine {
  readonly sign: "+" | "-" | " ";
  readonly line: number;
  readonly text: string;
}

/** One file of a change as its compare answered it; `lines` null where its patch was not read. */
export interface ChangeFileLines {
  readonly path: string;
  readonly lines: ReadonlyArray<DiffLine> | null;
}

/** A file's patch as git wrote it, line by line: added lines by their new number, removed by their old. */
export function diffLines(patch: string): ReadonlyArray<DiffLine> {
  const out: DiffLine[] = [];
  let before = 0;
  let after = 0;
  let inHunk = false;
  for (const line of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(line);
    if (hunk !== null) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith("\\")) continue;
    if (line.startsWith("diff --git")) {
      inHunk = false;
      continue;
    }
    const sign = line[0];
    const text = line.slice(1);
    if (sign === "+") out.push({ sign, line: after++, text });
    else if (sign === "-") out.push({ sign, line: before++, text });
    else if (sign === " ") {
      out.push({ sign, line: after, text });
      before += 1;
      after += 1;
    }
  }
  return out;
}

/** Where an element's words stand in the change. */
export type InChange =
  | { readonly kind: "in"; readonly path: string; readonly from: number; readonly to: number }
  /** Every line of the change was read and none of its own holds the words. */
  | { readonly kind: "not" }
  /** Unsaid: nothing to find it by, or the change not read whole. */
  | { readonly kind: "unknown" };

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
};

/** Words as a page shows them and a source writes them, made comparable. */
const plain = (text: string) =>
  text
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gu, (_, name: string) => ENTITIES[name] ?? "")
    .replace(/\{"\s*"\}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();

/**
 * What an element is found by in a source: its words whole where short, else its first few, never
 * fewer than eight letters (a word like "Home" stands in too many lines to say anything).
 */
function needlesOf(words: string): ReadonlyArray<string> {
  const said = plain(words.replace(/…$/u, ""));
  if (said.length < 8) return [];
  const parts = said.split(" ");
  const needles = new Set<string>();
  if (said.length <= 60 && !words.endsWith("…")) needles.add(said);
  for (let count = Math.min(parts.length, 6); count >= 2; count -= 1) {
    const needle = parts.slice(0, count).join(" ");
    if (needle.length >= 8) needles.add(needle);
  }
  return [...needles];
}

/**
 * Where an element's words stand among the lines the change adds (its page as the change makes
 * it) or removes (as it is now): the first file and run of lines that hold them.
 */
export function whereInChange(input: {
  readonly words: string;
  readonly side: ReviewSideName;
  readonly files: ReadonlyArray<ChangeFileLines>;
  /** The compare listed every file the change touches. */
  readonly whole: boolean;
}): InChange {
  const needles = needlesOf(input.words);
  if (needles.length === 0) return { kind: "unknown" };
  const own = input.side === "change" ? "+" : "-";
  for (const needle of needles) {
    for (const file of input.files) {
      const lines = (file.lines ?? []).filter((line) => line.sign === own);
      const hits = lines.filter((line) => plain(line.text).includes(needle));
      const first = hits[0];
      if (first === undefined) continue;
      let to = first.line;
      for (const hit of hits.slice(1)) {
        if (hit.line !== to + 1) break;
        to = hit.line;
      }
      return { kind: "in", path: file.path, from: first.line, to };
    }
  }
  return input.whole && input.files.every((file) => file.lines !== null)
    ? { kind: "not" }
    : { kind: "unknown" };
}

/** A place in the change as a person and the Mate read it: `src/Hero.tsx:12–14`. */
export const inChangeWords = (place: Extract<InChange, { kind: "in" }>): string =>
  `${place.path}:${String(place.from)}${place.to === place.from ? "" : `–${String(place.to)}`}`;

/** An element as its note names it: its tag and first words. */
export const elementWords = (element: Pick<DesignPageElement, "tag" | "words">): string =>
  element.words === "" ? `‹${element.tag}›` : `‹${element.tag}› ${element.words}`;

/**
 * Whether the Mate's answer changed a sent note's element: on a page read since, the element is
 * gone, says other words or stands elsewhere. Unsaid where the page is not read as itself now.
 */
export function elementChangedSince(
  element: Pick<DesignPageElement, "selector" | "words" | "x" | "y" | "w" | "h">,
  standing: PageStanding,
): boolean | null {
  if (standing.kind !== "page") return null;
  const now = standing.elements.find((each) => each.selector === element.selector);
  return (
    now === undefined ||
    now.words !== element.words ||
    Math.abs(now.x - element.x) > 2 ||
    Math.abs(now.y - element.y) > 2 ||
    Math.abs(now.w - element.w) > 2 ||
    Math.abs(now.h - element.h) > 2
  );
}

/** One difference between a page as it is now and as the change makes it, on the side it shows. */
export interface PageDifference {
  /**
   * `gone` stands on "Now"; the others on "This change". `look`: its own colours, borders, type or
   * picture; `colours`: the page's theme, one colour changed on many elements, said once.
   */
  readonly kind: "words" | "new" | "size" | "look" | "gone" | "colours";
  readonly element: DesignPageElement;
  /** The same element as it is now, where it is one of both. */
  readonly was?: DesignPageElement;
}

/** A size differs past a tenth of itself and a few pixels: less is the page reflowing around. */
const resized = (was: number, now: number) =>
  Math.abs(was - now) > 4 && Math.abs(was - now) > 0.1 * Math.max(was, now);
const parentOf = (selector: string) => selector.slice(0, Math.max(0, selector.lastIndexOf(" > ")));
const inside = (inner: DesignPageElement, outer: DesignPageElement) =>
  inner !== outer &&
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

/** The look's lines that changed, each `name from → to` as one key. */
function lookChanges(was: string | undefined, now: string | undefined): ReadonlyArray<string> {
  if (was === undefined || now === undefined || was === now) return [];
  const before = new Map(was.split("\n").map((line) => [line.slice(0, line.indexOf("=")), line]));
  return now
    .split("\n")
    .filter((line) => before.get(line.slice(0, line.indexOf("="))) !== line)
    .map((line) => `${before.get(line.slice(0, line.indexOf("="))) ?? ""} → ${line}`);
}
/** Lines of a theme: colours, backgrounds and borders. */
const COLOUR_LINE = /^(colour|background|border)=/u;
/** One colour changed on at least this many elements (none inside another) is the page's theme. */
const THEME_LEAST = 6;

/**
 * What differs between two reads of a page at one width, element by element: an element of the
 * change is the same as one of now by its tag and words, else by its place in the page
 * (`selector`). The same, it differs where its size does by more than a tenth (a move alone, or a
 * reflow, follows from what changed around it, never a difference of its own; nor does a size a
 * sibling's coming or going made), or where its look does; by its place only, its words changed;
 * matched by neither, it is new. An element of now that nothing of the change matches is gone.
 * Only the innermost of words and sizes is kept (a section's words change with its heading's), and
 * only the outermost of what is new or gone (a new section's insides are new with it) and of looks
 * (what a restyled box holds changes with it). One colour changed on many elements is the page's
 * theme: said once (`colours`), never on each.
 */
export function pageDifferences(
  now: ReadonlyArray<DesignPageElement>,
  change: ReadonlyArray<DesignPageElement>,
): ReadonlyArray<PageDifference> {
  const key = (element: DesignPageElement) => `${element.tag} ${element.words}`;
  const nowByWords = new Map<string, DesignPageElement[]>();
  for (const element of now)
    if (element.words !== "")
      nowByWords.set(key(element), [...(nowByWords.get(key(element)) ?? []), element]);
  const nowBySelector = new Map(now.map((element) => [element.selector, element]));
  const matched = new Set<DesignPageElement>();
  const found: Array<PageDifference & { readonly changes?: ReadonlyArray<string> }> = [];
  for (const element of change) {
    const same =
      element.words === ""
        ? undefined
        : nowByWords.get(key(element))?.find((each) => !matched.has(each));
    const placed = nowBySelector.get(element.selector);
    const was = same ?? (placed?.tag === element.tag && !matched.has(placed) ? placed : undefined);
    if (was === undefined) {
      found.push({ kind: "new", element });
      continue;
    }
    matched.add(was);
    const changes = lookChanges(was.look, element.look);
    if (was.words !== element.words) found.push({ kind: "words", element, was });
    else if (resized(was.w, element.w) || resized(was.h, element.h))
      found.push({ kind: "size", element, was });
    else if (changes.length > 0) found.push({ kind: "look", element, was, changes });
  }
  for (const element of now) if (!matched.has(element)) found.push({ kind: "gone", element });

  // A look that changed only as the box around it did is that box's.
  const looks = found.filter((difference) => difference.kind === "look");
  const ownLooks = looks.filter(
    (difference) =>
      !looks.some(
        (outer) =>
          inside(difference.element, outer.element) &&
          (difference.changes ?? []).every((line) => (outer.changes ?? []).includes(line)),
      ),
  );
  // The theme: a colour line changed the same way on many of those.
  const counts = new Map<string, number>();
  for (const difference of ownLooks)
    for (const line of difference.changes ?? [])
      if (COLOUR_LINE.test(line)) counts.set(line, (counts.get(line) ?? 0) + 1);
  const theme = new Set([...counts].filter(([, n]) => n >= THEME_LEAST).map(([line]) => line));

  const gone = found.filter((difference) => difference.kind === "gone");
  const shown = found.filter(({ kind }) => kind !== "gone" && kind !== "look");
  const kept = found.filter((difference) => {
    if (difference.kind === "look")
      return (
        ownLooks.includes(difference) && (difference.changes ?? []).some((line) => !theme.has(line))
      );
    if (difference.kind === "new" || difference.kind === "gone")
      return !found.some(
        (other) => other.kind === difference.kind && inside(difference.element, other.element),
      );
    // Words or a size that change with what changed inside them (or went from inside them),
    // and a size that follows from a sibling that came or went.
    const { was } = difference;
    const siblings = (selector: string) =>
      found.some(
        (other) =>
          (other.kind === "new" || other.kind === "gone") &&
          parentOf(other.element.selector) === parentOf(selector),
      );
    return (
      !shown.some((other) => inside(other.element, difference.element)) &&
      (was === undefined || !gone.some((other) => inside(other.element, was))) &&
      !(
        difference.kind === "size" &&
        (siblings(difference.element.selector) || (was !== undefined && siblings(was.selector)))
      )
    );
  });
  const out: PageDifference[] = kept.map(({ kind, element, was }) =>
    was === undefined ? { kind, element } : { kind, element, was },
  );
  if (theme.size === 0) return out;
  // The theme stands for the whole page: its first screen, on both sides.
  const page = {
    selector: "body",
    tag: "body",
    words: "",
    x: 0,
    y: 0,
    w: Math.max(0, ...change.map((element) => element.x + element.w)),
    h: 900,
  };
  return [{ kind: "colours", element: page, was: page }, ...out];
}
