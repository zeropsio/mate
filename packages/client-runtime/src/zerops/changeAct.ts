/**
 * What is being done to a change right now, in one vocabulary on every door to it — the
 * conversation's composer top and header, the menu's tags and marks, a change's chip, its rows —
 * so none says *Review* while its merge is on its way (the owner, 2026-11-17: "they do not change
 * / show indication when the merge is happening").
 *
 * A merge, a close and an ask to merge are the account's operations (`flowWrites.ts`): pending from
 * the press until HQ's records show their end, then done, refused or unresolved. Its Mate fixing it
 * is its conversation's row naming the change (`workingOn`), as the review says it
 * (`mateAtIt`). The review's own words for the same states are the source of these: "Merging into
 * main", "<Mate> is fixing it", "Not merged".
 *
 * Pure: no network, no clock, no platform globals.
 *
 * @module changeAct
 */
import type { ConversationWorkingOn } from "@t3tools/contracts";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { ChangeLink, HqChange, HqChangePress } from "@t3tools/shared/hqChanges";
import type { ChangeReviewLook } from "./draftLook.ts";

import type { OperationProgress } from "./operationProgress.ts";

export type ChangeAct =
  /** Its merge was pressed and is on its way: HQ's records do not show its end yet. */
  | { readonly kind: "merging" }
  /** Its merge, pressed here, ended merged. */
  | { readonly kind: "merged" }
  /** Its merge, pressed here, was refused, never sent, or ended without merging. */
  | { readonly kind: "merge-failed"; readonly reason: string }
  /**
   * Its merge, pressed here, ended without HQ saying how: a lost answer, an observation that ran
   * out. Never a failure nobody reported — and never still merging, which nothing follows any more.
   */
  | { readonly kind: "merge-unconfirmed" }
  /** Closing it without merging is on its way. */
  | { readonly kind: "closing" }
  /** Its merge is being asked of the people who merge. */
  | { readonly kind: "asking" }
  /** Its Mate works on it, asked from its review (`workingOn`). */
  | { readonly kind: "fixing"; readonly mateName: string }
  /** HQ is adding it to the app (its state `adding` or `merging`), in `addingLine`'s words. */
  | { readonly kind: "adding"; readonly line: string };

/** One verb's press on a change, as the account holds it: on its way, and where its operation stands. */
export interface ChangeVerbRead {
  readonly pending: boolean;
  /** Its operation's progress, once it was recorded; absent before, or for a verb never pressed. */
  readonly progress?: OperationProgress | undefined;
  /** HQ's current state of an addition, when its answer or the stream supplies it. */
  readonly state?: string | undefined;
}

/** A change's facts as HQ gave them: its head and its last move. */
export interface ChangeFacts {
  readonly head?: string | undefined;
  readonly updatedAt?: string | undefined;
}

const MERGING: ChangeAct = { kind: "merging" };
const MERGED: ChangeAct = { kind: "merged" };
const UNCONFIRMED: ChangeAct = { kind: "merge-unconfirmed" };
const CLOSING: ChangeAct = { kind: "closing" };
const ASKING: ChangeAct = { kind: "asking" };

/** What HQ's end of a merge says where it named no reason. */
const NOT_MERGED = "HQ did not merge it.";

/**
 * A change's act from its verbs' presses: a press on its way first (merge, then close, then ask),
 * then its Mate at work on it, then how its last merge ended. Merging only while the merge is on its
 * way: once it ended, HQ's word is merged, refused, or nothing — and nothing is said as such.
 */
export function changeActOf(input: {
  readonly merge?: ChangeVerbRead | undefined;
  readonly close?: ChangeVerbRead | undefined;
  readonly ask?: ChangeVerbRead | undefined;
  /** Its Mate works on it, by its name (`worksOnChange`). */
  readonly fixing?: string | undefined;
}): ChangeAct | undefined {
  const { merge } = input;
  if (merge?.pending === true) return MERGING;
  if (input.close?.pending === true) return CLOSING;
  if (input.ask?.pending === true) return ASKING;
  if (input.fixing !== undefined) return { kind: "fixing", mateName: input.fixing };
  const progress = merge?.progress;
  if (progress === undefined) return undefined;
  switch (progress.stage) {
    case "done":
      if (progress.outcome === "succeeded") return merge?.state === "merged" ? MERGED : undefined;
      return progress.outcome === "failed"
        ? { kind: "merge-failed", reason: progress.reason ?? NOT_MERGED }
        : undefined;
    case "refused":
      return { kind: "merge-failed", reason: progress.reason };
    case "unsent":
      return { kind: "merge-failed", reason: progress.reason ?? "HQ could not be reached." };
    case "unknown":
      return undefined;
    default:
      // Ended with no word of how — a lost answer, an observation that ran out: unknown, not failed.
      return UNCONFIRMED;
  }
}

/**
 * Whether an ended merge's word still stands for the change as it is now: a refusal or an unknown
 * end is about the change as it was pressed, and goes once HQ's facts of it moved since — a push, a
 * new check — where its review says anew.
 */
export function changeActStands(
  act: ChangeAct | undefined,
  pressed: ChangeFacts | undefined,
  now: ChangeFacts,
): ChangeAct | undefined {
  if (act?.kind !== "merge-failed" && act?.kind !== "merge-unconfirmed") return act;
  const moved = (at: string | undefined, then: string | undefined) =>
    at !== undefined && then !== undefined && at !== then;
  return moved(now.head, pressed?.head) || moved(now.updatedAt, pressed?.updatedAt)
    ? undefined
    : act;
}

/** Whether an act holds the change's next step: it waits on HQ or its Mate, never on the person. */
export function changeActBusy(act: ChangeAct | undefined): boolean {
  return (
    act?.kind === "merging" ||
    act?.kind === "closing" ||
    act?.kind === "asking" ||
    act?.kind === "fixing" ||
    act?.kind === "adding"
  );
}

export interface ChangeActWords {
  /** Where the change is named by its number: "Merging #7…", "#7 merged", "Couldn't merge #7". */
  readonly title: string;
  /** Where the change is already named, as a tag's word or after its name: "Merging…". */
  readonly word: string;
  readonly tone: ServiceStatusToneId;
}

/** An act's words, for the change numbered `number`. */
export function changeActWords(act: ChangeAct, number: number): ChangeActWords {
  const n = `#${String(number)}`;
  switch (act.kind) {
    case "merging":
      return { title: `Merging ${n}…`, word: "Merging…", tone: "busy" };
    case "merged":
      return { title: `${n} merged`, word: "Merged", tone: "ok" };
    case "merge-failed":
      return { title: `Couldn't merge ${n}`, word: "Couldn't merge", tone: "attention" };
    case "merge-unconfirmed":
      return { title: `HQ didn't confirm ${n}'s merge`, word: "Not confirmed", tone: "attention" };
    case "closing":
      return { title: `Closing ${n}…`, word: "Closing…", tone: "busy" };
    case "asking":
      return { title: `Asking to merge ${n}…`, word: "Asking…", tone: "busy" };
    case "fixing":
      return { title: `${act.mateName} is fixing ${n}`, word: "Fixing…", tone: "busy" };
    case "adding":
      return { title: act.line, word: "Adding…", tone: "busy" };
  }
}

/**
 * Whether a Mate's conversations work on this change (`workingOn`): the change by its repository
 * and number, at the head it has — a push since moves it on, and the new head's verdict stands.
 */
export function worksOnChange(
  workingOn: ReadonlyArray<ConversationWorkingOn> | undefined,
  pull: {
    readonly repository?: string | undefined;
    readonly number: number;
    readonly headSha?: string | undefined;
  },
): boolean {
  return (workingOn ?? []).some(
    (on) =>
      on.kind === "change" &&
      on.repo === pull.repository &&
      on.number === pull.number &&
      (on.head === undefined || on.head === pull.headSha),
  );
}

/** Pin each offered write to the Draft, Accepted version or setup head on screen. */
function reviewWrite(
  press: HqChangePress,
  change: HqChange,
  look: ChangeReviewLook,
  userId?: string,
) {
  const revision =
    look.revision ??
    (look.version === undefined ? undefined : { head: look.version.head, text: look.version.text });
  const described =
    revision?.head == null
      ? undefined
      : {
          expectedHead: revision.head,
          expectedText: revision.text,
        };
  const version = look.version === undefined ? undefined : { expectedVersion: look.version.number };
  switch (press) {
    case "review":
      return undefined;
    case "accept":
      return described === undefined
        ? undefined
        : { kind: "accept-revision" as const, ...described };
    case "stop": {
      const build = change.previewBuild;
      const pin = build?.origin === "accept" ? described : version;
      return build === undefined || pin === undefined
        ? undefined
        : {
            kind: "stop-preview-build" as const,
            buildId: build.id,
            ...pin,
          };
    }
    case "rebuild":
      return version === undefined ? undefined : { kind: "rebuild-version" as const, ...version };
    case "merge": {
      const pin =
        version ??
        (change.repo === "group" && look.head !== null ? { expectedHead: look.head } : undefined);
      return pin === undefined ? undefined : { kind: "merge-reviewed-change" as const, ...pin };
    }
    case "ask":
      return version === undefined || userId === undefined
        ? undefined
        : {
            kind: "ask-version-merge" as const,
            ...version,
            userId,
          };
    case "take-back":
      return version === undefined
        ? undefined
        : { kind: "take-back-version-merge-ask" as const, ...version };
    case "drop": {
      const kind = "close-reviewed-change" as const;
      if (change.acceptedVersion !== undefined) {
        return { kind, expectedVersion: change.acceptedVersion.number };
      }
      if (look.revision !== undefined) {
        return { kind, expectedHead: look.revision.head, expectedText: look.revision.text };
      }
      return change.repo === "group" ? { kind, expectedHead: look.head } : undefined;
    }
    case "hand-author":
      return described === undefined || userId === undefined
        ? undefined
        : {
            kind: "hand-draft-author" as const,
            ...described,
            userId,
          };
  }
}

type ReviewWrite = NonNullable<ReturnType<typeof reviewWrite>> & { readonly link: ChangeLink };
export type ReviewAction =
  | { readonly press: "review"; readonly version: number | undefined }
  | { readonly press: Exclude<HqChangePress, "review">; readonly write: ReviewWrite };

export function reviewChangeVersion(
  version: number | undefined,
): Extract<ReviewAction, { press: "review" }> {
  return { press: "review", version };
}

/** Ordered exactly as HQ offers each press. Each named Ask carries its own pin. */
export function changeReviewActions(
  change: HqChange,
  look: ChangeReviewLook,
  mateOwnerId: string | undefined,
): ReadonlyArray<ReviewAction> {
  const link = { appId: change.appId, repo: change.repo, number: change.number };
  return (look.row?.presses ?? []).flatMap<ReviewAction>((press) => {
    if (press === "review") return [reviewChangeVersion(look.version?.number)];
    const recipients =
      press === "ask"
        ? (change.mergeCandidates ?? []).filter((id) => id !== change.asked?.userId)
        : [press === "hand-author" ? mateOwnerId : undefined];
    return recipients.flatMap((id) => {
      const write = reviewWrite(press, change, look, id);
      return write === undefined ? [] : [{ press, write: { ...write, link } }];
    });
  });
}

/** A receipt acknowledges the press. The refreshed HQ read tells where the change stands. */
export function changeReviewReceipt(progress: OperationProgress) {
  switch (progress.stage) {
    case "refused":
      return progress.code === "revision_moved"
        ? { kind: "moved" as const }
        : { kind: "refused" as const, reason: progress.reason };
    case "accepted":
    case "reflected":
      return { kind: "read" as const };
    case "done":
      return progress.outcome === "succeeded"
        ? { kind: "read" as const }
        : { kind: "refused" as const, reason: progress.reason };
    case "unsent":
      return { kind: "retry" as const, reason: progress.reason };
    case "uncertain":
      return progress.next === "ask-owner-again"
        ? { kind: "retry" as const, reason: undefined }
        : { kind: "pending" as const };
    case "unresolved":
      return { kind: "unanswered" as const, reason: progress.reason };
    case "unknown":
    case "submitting":
      return { kind: "pending" as const };
  }
}
