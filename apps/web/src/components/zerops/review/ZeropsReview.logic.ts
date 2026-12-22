import { addressOrigin } from "~/zerops/useProjectedHqPicture";

export { crewLandCommand } from "~/zerops/useCrewTaskSheet";
export { keyStaysInReview } from "./reviewKeys.logic";

export {
  changeTitleKey,
  releaseChangeRows,
  releaseOfferRows,
  releaseSheetRows,
  type ReleaseSheetChangeRow as ReleaseChangeRow,
} from "~/zerops/useReleaseSheet";

/**
 * The review's own decisions that are about drawing it, not about the change:
 * its kind line, where it opens from, which key presses it, whose words say
 * what the change does, which of its description's pictures are read as the
 * person, and how much of a long diff, a long run of commits or a long
 * conversation stands before its fold. What the verdict says is
 * `reviewVerdict.ts`'s.
 *
 * Pure: no DOM, no clock.
 */

/**
 * Where a review stands: a dialog over the conversation, a quick look with its way to the page;
 * the page itself, at its own address; or the side panel's Changes, under the panel's head, which
 * names the change. The same sections in each, in the same words.
 */
export type ReviewFrame = "dialog" | "page" | "panel";

/**
 * What a change's review says it does, first: the description its Mate wrote of it; while the
 * change's record is read, the room its words will take; and where it wrote none, nothing at all —
 * no heading over no words. HQ keeps an undescribed change's body empty, so blank words are none.
 * A run's reply is never borrowed: it may be about other changes.
 */
type ReviewDescription =
  | { readonly kind: "body"; readonly text: string }
  | { readonly kind: "reading" }
  | { readonly kind: "none" };

export function reviewDescription(input: {
  readonly description: string | undefined;
  /** The change's record, which may hold its description, is still read. */
  readonly reading: boolean;
}): ReviewDescription {
  if (input.description !== undefined && input.description.trim() !== "")
    return { kind: "body", text: input.description };
  return input.reading ? { kind: "reading" } : { kind: "none" };
}

/**
 * Whether a description heads one of its own parts with the section's label — "## What it does"
 * under the label "What it does": the label then says nothing the description does not, and goes.
 * A heading counts at any level, in any case, with a colon after it; one inside code does not.
 */
export function descriptionHeads(text: string, label: string): boolean {
  const wanted = label.trim().toLocaleLowerCase();
  let fenced = false;
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line.startsWith("```") || line.startsWith("~~~")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/u.exec(line);
    if (heading?.[1]?.replace(/:$/u, "").trim().toLocaleLowerCase() === wanted) return true;
  }
  return false;
}

/** The tallest a description's picture stands (its `max-h` in `ReviewDescription`). */
const REVIEW_PICTURE_MAX_HEIGHT = 560;

/** The widest or tallest a picture a description sizes can be; anything past it is no size. */
const PICTURE_SIZE_MAX = 16384;

/**
 * The box a description's picture holds before its bytes arrive, from the width and height its
 * description gives it (zcp writes `<img alt width height src>`): its shape, and its width drawn
 * the way the picture itself is — the column's at most, its own at most, and no wider than keeps
 * it within {@link REVIEW_PICTURE_MAX_HEIGHT}. So the picture lands in the room it was given and
 * nothing moves. `null` where no whole size is given: the picture takes its room when it arrives.
 */
export function reviewPictureBox(
  width: string | number | undefined,
  height: string | number | undefined,
): { readonly aspectRatio: string; readonly width: string } | null {
  const w = pictureSize(width);
  const h = pictureSize(height);
  if (w === null || h === null) return null;
  const widest = Math.min(w, Math.floor((REVIEW_PICTURE_MAX_HEIGHT * w) / h));
  return { aspectRatio: `${String(w)} / ${String(h)}`, width: `min(100%, ${String(widest)}px)` };
}

function pictureSize(value: string | number | undefined): number | null {
  const size = typeof value === "number" ? value : value === undefined ? Number.NaN : Number(value);
  return Number.isInteger(size) && size > 0 && size <= PICTURE_SIZE_MAX ? size : null;
}

/** `](/…)` in Markdown, and `src="/…"` or `href="/…"` in its HTML: an address with no host. */
const HOSTLESS_ADDRESS = /(\]\(\s*<?|\b(?:src|href)\s*=\s*["']?)\/(?!\/)/gu;
/** A line that opens or closes a fenced block of code. */
const FENCE = /^\s{0,3}(?:```|~~~)/u;

/**
 * A description with every address written without its host pointing at the organization's
 * official HQ, so its pictures are read there and its links open the change they name. Code is
 * left as it was written.
 */
export function absoluteDescription(text: string, hqAddress: string | undefined): string {
  const hq = addressOrigin(hqAddress);
  if (hq === null) return text;
  let inCode = false;
  return text
    .split("\n")
    .map((line) => {
      if (FENCE.test(line)) {
        inCode = !inCode;
        return line;
      }
      return inCode ? line : line.replace(HOSTLESS_ADDRESS, `$1${hq}/`);
    })
    .join("\n");
}

/** A picture in Markdown (`![alt](src)`) or in its HTML (`<img … src="…">`). */
const DESCRIPTION_PICTURE =
  /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)|<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/iu;

/**
 * The first picture a change's description shows, outside its code: what the change looks like, in
 * its Mate's own words. None where it shows none.
 */
export function descriptionFirstPicture(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  let inCode = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const found = DESCRIPTION_PICTURE.exec(line);
    const src = found?.[1] ?? found?.[2];
    if (src !== undefined) return src;
  }
  return undefined;
}

/** A Markdown block that is only a picture: an image, linked or not, or an `<img>`. */
const PICTURE_ONLY =
  /^(?:\[?!\[[^\]]*\]\([^)]*\)\]?(?:\([^)]*\))?|<img\b[^>]*>|<p>\s*<img\b[^>]*>\s*<\/p>)$/iu;

/**
 * A description split the way a change's page says it: its first paragraph of words (`lead`), the
 * first block that is only a picture (`picture`), and the rest behind More. Headings never lead;
 * code stays whole in its block. Each part is Markdown as written; an empty part is "".
 */
export function descriptionParts(text: string): {
  readonly lead: string;
  readonly picture: string;
  readonly rest: string;
} {
  const blocks: string[] = [];
  let current: string[] = [];
  let inCode = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) inCode = !inCode;
    if (!inCode && line.trim() === "") {
      if (current.length > 0) blocks.push(current.join("\n"));
      current = [];
      continue;
    }
    current.push(line);
  }
  if (current.length > 0) blocks.push(current.join("\n"));
  const isPicture = (block: string) => PICTURE_ONLY.test(block.trim());
  const isWords = (block: string) =>
    !isPicture(block) && !/^\s{0,3}#{1,6}\s/u.test(block) && !FENCE.test(block);
  const lead = blocks.findIndex(isWords);
  const picture = blocks.findIndex(isPicture);
  return {
    lead: lead === -1 ? "" : (blocks[lead] ?? ""),
    picture: picture === -1 ? "" : (blocks[picture] ?? ""),
    rest: blocks.filter((_, index) => index !== lead && index !== picture).join("\n\n"),
  };
}

/** How many of a change's commits stand before "Show all N". */
const REVIEW_COMMITS_SHOWN = 5;

/**
 * How many commits stand (D4): all of a short run — folding one or two away saves nothing — and
 * the newest few of a long one, with "Show all N" (`rest`, the total) opening the rest in place.
 */
export function commitFold(input: { readonly total: number; readonly all: boolean }): {
  readonly shown: number;
  readonly rest: number | undefined;
} {
  const folds = !input.all && input.total > REVIEW_COMMITS_SHOWN + 2;
  return folds
    ? { shown: REVIEW_COMMITS_SHOWN, rest: input.total }
    : { shown: input.total, rest: undefined };
}

/** How many lines of one file's diff stand before "Show all N lines" opens the rest. */
const REVIEW_DIFF_LINES_SHOWN = 400;
/** A file's diff longer than this is never drawn whole here. */
const REVIEW_DIFF_LINES_MAX = 2_000;

/** What follows the lines a file's diff shows: the way to the rest, or that it is not here. */
type DiffRest =
  | { readonly kind: "show"; readonly label: string }
  | { readonly kind: "cut"; readonly words: string };

/**
 * How much of one file's diff stands (D4): its first lines, all of them once opened — and where
 * it is too long to show here, what is missing, said.
 */
export function diffFold(input: { readonly total: number; readonly all: boolean }): {
  readonly shown: number;
  readonly rest: DiffRest | undefined;
} {
  const { total } = input;
  const tooMany = total > REVIEW_DIFF_LINES_MAX;
  const shown = input.all && !tooMany ? total : Math.min(total, REVIEW_DIFF_LINES_SHOWN);
  if (tooMany) {
    return {
      shown,
      rest: { kind: "cut", words: `${String(total - shown)} more lines, too many to show here.` },
    };
  }
  if (shown < total) {
    return { shown, rest: { kind: "show", label: `Show all ${String(total)} lines` } };
  }
  return { shown, rest: undefined };
}

/** The status letter in a file row's 16 px box. */
export function changeFileLetter(status: string): "A" | "M" | "D" | "R" | "C" {
  switch (status) {
    case "added":
      return "A";
    case "deleted":
    case "removed":
      return "D";
    case "renamed":
      return "R";
    case "copied":
      return "C";
    default:
      return "M";
  }
}

/** A folded row's count where HQ has not recorded what it counts: never a 0 that reads as none. */
export const NOT_RECORDED_ASIDE = "Not known yet";

/** A roll back's two lists: what production runs that it takes off, and what it brings back. */
export type RollbackSide = "leaving" | "coming-back";

/**
 * What a roll back's list says where it has no rows: HQ still comparing, why it could not, a
 * release HQ recorded no membership for, or — an answer as well — that nothing moves that way.
 */
export function rollbackListNote(
  side: RollbackSide,
  list:
    | { readonly state: "reading" }
    | { readonly state: "unrecorded" }
    | { readonly state: "failed"; readonly reason: string }
    | { readonly state: "known" },
): string {
  switch (list.state) {
    case "reading":
      return "Comparing…";
    case "unrecorded":
      return "Not known yet.";
    case "failed":
      return `Can't tell what ${side === "leaving" ? "leaves production" : "comes back"}: ${list.reason.replace(/\.$/u, "")}.`;
    case "known":
      return side === "leaving" ? "Nothing leaves production." : "Nothing comes back.";
  }
}

/**
 * The commits a release carries that no change landed: counted from HQ's offer, listed on ask. The
 * words say only that, calmly: how such a commit got into the code is not known, so it is not told.
 */
export function outsideCommitsWords(count: number, atLeast: boolean): string {
  return `${String(count)}${atLeast ? "+" : ""} ${count === 1 && !atLeast ? "commit" : "commits"} came in without a change`;
}

/** A commit outside changes, on its row. */
export const OUTSIDE_COMMIT_WORDS = {
  /** Its author where git names none. */
  noAuthor: "No author",
} as const;
