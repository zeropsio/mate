/**
 * What a release says wherever it is summed up (a place row, Production's page, its list of
 * releases): how many changes and who made them, never one of its titles. Its list lives in the
 * release's sheet, which the summary opens.
 *
 * Pure: no React.
 */
import { LINK_WORDS, PLACE_STATE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { NextReleaseStanding } from "@t3tools/client-runtime/data/projections/work";
import { countWords } from "@t3tools/shared/listWords";

/** How many faces a stack shows before "+N". */
const FACES_SHOWN = 3;

/** A stack's fold: its first three faces, then how many more made changes too. */
export function faceFold<T>(faces: ReadonlyArray<T>): {
  readonly shown: ReadonlyArray<T>;
  readonly more: number;
} {
  return { shown: faces.slice(0, FACES_SHOWN), more: Math.max(0, faces.length - FACES_SHOWN) };
}

/**
 * Who made a release's changes: each Mate once, in the changes' order, so never more than its
 * changes; none at all where the maker of any change is not known (a commit no Mate made, or a
 * change HQ recorded without its Mate), so the faces are never a sample of the makers.
 */
export function makersOf(
  changes: ReadonlyArray<{ readonly mateProjectId: string | undefined }>,
): ReadonlyArray<string> {
  const makers = changes.map(({ mateProjectId }) => mateProjectId);
  if (makers.some((maker) => maker === undefined)) return [];
  return [...new Set(makers.filter((maker) => maker !== undefined))];
}

/** "1 change", "15 changes". */
export const changesWords = (count: number): string => countWords(count, "change", "changes");

const RELEASE_SUMMARY_WORDS = {
  first: "First release",
  /** A Stage that runs what Production runs. */
  same: "Same as Live",
  /** No Stage, and nothing merged since the live release. */
  nothing: "Nothing waiting",
} as const;

/**
 * The next release as a place row says it: unread; nothing waits (before anything is live, that it
 * is not live yet; on a Stage, that it runs the same as Live; without one, that nothing waits); or
 * what waits — named First release before anything is live — with how many changes (none where HQ
 * does not count them) and who made them.
 */
export type NextReleaseSummary =
  | { readonly kind: "reading" }
  | { readonly kind: "idle"; readonly words: string }
  | {
      readonly kind: "waits";
      readonly name: string;
      readonly count: number | undefined;
      readonly makers: ReadonlyArray<string>;
    };

export function nextReleaseSummary(input: {
  /** Against Live (`nextReleaseStanding`); none while HQ's Work is unread. */
  readonly standing: NextReleaseStanding | undefined;
  /** Each change it carries once, by its Mate (`releaseOfferRows`). */
  readonly carries: ReadonlyArray<{ readonly mateProjectId: string | undefined }>;
  /** The application has a Stage that runs it. */
  readonly stage: boolean;
}): NextReleaseSummary {
  const { standing, carries, stage } = input;
  if (standing === undefined) return { kind: "reading" };
  const count = carries.length > 0 ? carries.length : standing.kind === "same" ? 0 : standing.count;
  if (count === 0)
    return {
      kind: "idle",
      words:
        standing.kind === "first"
          ? PLACE_STATE_WORDS.notLive
          : stage
            ? RELEASE_SUMMARY_WORDS.same
            : RELEASE_SUMMARY_WORDS.nothing,
    };
  return {
    kind: "waits",
    name: standing.kind === "first" ? RELEASE_SUMMARY_WORDS.first : LINK_WORDS.next,
    count,
    makers: makersOf(carries),
  };
}
