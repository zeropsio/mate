import type { ChangeSheetDetail } from "@t3tools/client-runtime/data/changeSheet";
import { checkoutPathFor, type CheckoutLease } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId } from "@t3tools/contracts";

import type { ComposerThreadTarget } from "~/composerDraftStore";
import { buildChangeLinesComment } from "~/reviewCommentContext";
import { randomUUID } from "~/lib/utils";
import { useComposerDraftStore } from "~/composerDraftStore";

import type { ChangeDiffFile } from "@t3tools/client-runtime/zerops";

import { useCopyWork, type CopyWork, type CopyWorkFile } from "./useCopyWork";

/** The conversation a change's page stands in: its composer and its code on the Mate's computer. */
export interface ChangeConversation {
  readonly composerDraftTarget: ComposerThreadTarget | null;
  readonly copy: {
    readonly environmentId: EnvironmentId;
    readonly cwd: string;
    readonly leases: ReadonlyArray<CheckoutLease>;
  } | null;
}

/** The group of what a Mate's copy holds beyond its change, with its own diffs and Read again. */
export interface AheadFiles {
  /** "Not in #N yet", or "Not in a Draft yet". */
  readonly title: string;
  readonly files: ReadonlyArray<CopyWorkFile>;
  readonly diffOf: (path: string) => {
    readonly kind: "read";
    readonly file: ChangeDiffFile | undefined;
    readonly cut: boolean;
  };
  readonly onReadAgain: () => void;
}

/** A note on lines of a file's diff, as it goes to the composer. */
export interface LineNote {
  readonly filePath: string;
  readonly lines: ReadonlyArray<{
    readonly sign: "+" | "-" | " ";
    readonly number: number;
    readonly text: string;
  }>;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly text: string;
}

export const AHEAD_TITLES = {
  draft: (number: number) => `Not in #${String(number)} yet`,
  none: "Not in a Draft yet",
} as const;

/** A copy's work as the files' list reads it. */
function aheadOf(title: string, work: CopyWork | undefined): AheadFiles | undefined {
  if (work === undefined) return undefined;
  return {
    title,
    files: work.files,
    diffOf: (path) => ({ kind: "read", file: work.diffOf(path), cut: false }),
    onReadAgain: work.readAgain,
  };
}

/**
 * What the change's copy holds that the change does not yet: the conversation's checkout of its
 * branch (the lease that holds it, else the conversation's code folder), read against the head HQ
 * holds of it there. Only where that checkout is on the change's branch: a copy on another branch
 * holds no work of this change. None while its Mate runs nothing more, or does not answer.
 */
export function useChangeCopyAhead(
  detail: ChangeSheetDetail,
  conversation: ChangeConversation | undefined,
): AheadFiles | undefined {
  const { change } = detail;
  const copy = conversation?.copy ?? null;
  const branch = change.branch;
  const lease = copy?.leases.find((each) => each.branch === branch);
  const repo =
    lease === undefined
      ? change.repos.length === 1
        ? change.repos[0]
        : undefined
      : (change.repos.find((each) => each.repo === lease.repo) ??
        (change.repos.length === 1 ? change.repos[0] : undefined));
  const head = repo?.head ?? undefined;
  const work = useCopyWork(
    copy === null || branch === undefined || head === undefined || change.mergedAt !== undefined
      ? null
      : {
          environmentId: copy.environmentId,
          cwd: lease === undefined ? copy.cwd : checkoutPathFor(lease.alias),
          baseRef: head,
        },
  );
  return aheadOf(AHEAD_TITLES.draft(change.number), work?.branch === branch ? work : undefined);
}

/**
 * A note on a diff's lines, sent to the conversation's composer (`addReviewComment`) in `section`,
 * where the message carries it; none where the conversation cannot write.
 */
export function useLineNote(
  composer: ComposerThreadTarget | null,
  section: { readonly id: string; readonly title: string },
): ((note: LineNote) => void) | undefined {
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  if (composer === null) return undefined;
  return (note) =>
    addReviewComment(composer, buildChangeLinesComment({ ...note, id: randomUUID(), section }));
}

/** A copy's work beyond no Draft, on the conversation's code folder: the merged app's group. */
export function useCopyAheadOfDrafts(copy: ChangeConversation["copy"]): AheadFiles | undefined {
  const work = useCopyWork(
    copy === null ? null : { environmentId: copy.environmentId, cwd: copy.cwd },
  );
  // Work on a branch is a Draft's, which its own Changes shows; only the merged code's own is none's.
  return aheadOf(
    AHEAD_TITLES.none,
    work !== undefined && (work.branch === undefined || work.branch === MAIN_BRANCH)
      ? work
      : undefined,
  );
}

/** The branch of the merged code, the one branch HQ merges into. */
const MAIN_BRANCH = "main";
