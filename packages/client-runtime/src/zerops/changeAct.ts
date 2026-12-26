import { listWords } from "@t3tools/shared/listWords";
import type {
  ChangeLink,
  ChangeRevisionPin,
  HqChange,
  HqChangePress,
  StopBuildPin,
} from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

import { changeReference } from "./baseNote.ts";
import type { ChangeReviewLook } from "./draftLook.ts";
import { isRecipeChange } from "./projectFlow.ts";

import type { OperationProgress } from "./operationProgress.ts";
import type { ChangeBasePress, ChangeBaseRepair } from "./standingTable.ts";

/** Stop names the accepted version for a Rebuild and the described revision for an Accept. */
function stopPreviewBuildPin(
  build: HqChange["previewBuild"],
  described: ChangeRevisionPin | undefined,
): StopBuildPin | undefined {
  if (build === undefined) return undefined;
  const rebuilt = build.version === undefined ? undefined : { expectedVersion: build.version };
  const pin = build.origin === "rebuild" ? rebuilt : described;
  return pin === undefined ? undefined : { buildId: build.id, ...pin };
}

const NOBODY: ReadonlyArray<string> = [];

/** Pin each offered write to the Draft, Accepted version or setup head on screen. */
function reviewWrite(
  press: HqChangePress,
  change: HqChange,
  look: ChangeReviewLook,
  readerId: string | undefined,
) {
  const revision =
    look.revision ??
    (look.version === undefined ? undefined : { heads: look.heads, text: look.version.text });
  const described: ChangeRevisionPin | undefined =
    revision === undefined || Object.keys(revision.heads).length === 0
      ? undefined
      : { expectedHeads: revision.heads, expectedText: revision.text };
  // A recipe change pins its one head in the recipe repository.
  const recipeHead = isRecipeChange(change) ? (look.heads[RECIPE_REPO] ?? null) : undefined;
  const version = look.version === undefined ? undefined : { expectedVersion: look.version.number };
  // What a merge takes, and an ask for one: the accepted version, a recipe change's head.
  const mergePin = version ?? (recipeHead == null ? undefined : { expectedHead: recipeHead });
  switch (press) {
    case "review":
      return undefined;
    case "accept":
    case "accept-merge":
    case "force-merge":
      return described === undefined
        ? undefined
        : {
            kind: "accept-revision" as const,
            ...described,
            wish:
              press === "accept"
                ? ("change" as const)
                : press === "force-merge"
                  ? ("force" as const)
                  : ("merge" as const),
          };
    case "not-now":
      return version === undefined
        ? undefined
        : { kind: "stop-automatic-merge" as const, ...version };
    case "try-again":
      return { kind: "resume-draft-rule" as const };
    case "stop": {
      const pin = stopPreviewBuildPin(change.previewBuild, described);
      return pin === undefined ? undefined : { kind: "stop-preview-build" as const, ...pin };
    }
    case "rebuild":
      return version === undefined ? undefined : { kind: "rebuild-version" as const, ...version };
    case "rebuild-merge":
      return version === undefined
        ? undefined
        : { kind: "rebuild-version" as const, ...version, wish: "merge" as const };
    case "merge":
      return mergePin === undefined
        ? undefined
        : { kind: "merge-reviewed-change" as const, ...mergePin };
    // Whom it asks is picked at the press (`askingPeople`).
    case "ask":
      return mergePin === undefined
        ? undefined
        : { kind: "ask-version-merge" as const, ...mergePin, userIds: NOBODY };
    case "take-back":
      return mergePin === undefined
        ? undefined
        : { kind: "take-back-version-merge-ask" as const, ...mergePin };
    // It answers the reader's own ask on screen, so a newer one still asks.
    case "decline-ask": {
      const asked = change.mergeAsks?.find(
        ({ userId, declinedAt }) => userId === readerId && declinedAt === undefined,
      );
      return asked === undefined
        ? undefined
        : { kind: "decline-version-merge-ask" as const, askedAt: asked.at };
    }
    // It answers the revision on screen; a note, where the person writes one, is added at the press.
    case "send-back": {
      if (described === undefined) return undefined;
      const back: { readonly kind: "send-back-draft"; readonly note?: string } & ChangeRevisionPin =
        { kind: "send-back-draft", ...described };
      return back;
    }
    case "drop": {
      const kind = "close-reviewed-change" as const;
      // With a newer Draft beside the version, its revision goes too, whichever of them is on screen:
      // the sheet shows both, and unseen newer work is never dropped.
      if (change.acceptedVersion !== undefined) {
        const newer = look.revision ?? change.revision;
        const draft =
          newer === undefined ? {} : { expectedHeads: newer.heads, expectedText: newer.text };
        return { kind, expectedVersion: change.acceptedVersion.number, ...draft };
      }
      if (recipeHead !== undefined) return { kind, expectedHead: recipeHead };
      if (look.revision !== undefined) {
        return { kind, expectedHeads: look.revision.heads, expectedText: look.revision.text };
      }
      return undefined;
    }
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

/** An offered write with whom the reader picked: an ask for its merge asks them, and nobody is no ask. */
export function askingPeople<Action extends ReviewAction>(
  action: Action,
  people: ReadonlyArray<string> = NOBODY,
): Action | undefined {
  if (!("write" in action) || action.write.kind !== "ask-version-merge") return action;
  return people.length === 0
    ? undefined
    : { ...action, write: { ...action.write, userIds: people } };
}

/** Ordered exactly as HQ offers each press. */
export function changeReviewActions(
  change: HqChange,
  look: ChangeReviewLook,
  readerId?: string,
): ReadonlyArray<ReviewAction> {
  const link = { appId: change.appId, number: change.number };
  return (look.row?.presses ?? []).flatMap<ReviewAction>((press) => {
    if (press === "review") return [reviewChangeVersion(look.version?.number)];
    const write = reviewWrite(press, change, look, readerId);
    return write === undefined ? [] : [{ press, write: { ...write, link } }];
  });
}

/** Route one press to the change's conversation or to the base's review. */
export function actOnBasePress(
  change: Pick<HqChange, "appId" | "number" | "mateProjectId">,
  press: ChangeBasePress,
  to: {
    readonly mate: string;
    readonly title: string;
    readonly titleOf: (number: number) => string | undefined;
    readonly askMate: (mateProjectId: string, prompt: string, link: ChangeLink) => void;
    readonly view: (link: ChangeLink) => void;
  },
): void {
  const link = { appId: change.appId, number: change.number };
  if (press.kind === "view-base") return to.view({ ...link, number: press.number });
  const related = repairRelated(press, to.titleOf);
  const { prompt } = baseRepairWords(press.kind, to.mate, to.title, related);
  to.askMate(change.mateProjectId, prompt, link);
}

/** The changes a repair names: its base, held work, or every change HQ's refusal lists. */
export function repairRelated(
  press: ChangeBaseRepair,
  titleOf: (number: number) => string | undefined,
): string {
  if ("numbers" in press)
    return listWords(press.numbers.map((number) => changeReference(number, titleOf)));
  return press.number === undefined ? "its base" : changeReference(press.number, titleOf);
}

export function baseRepairWords(
  kind: ChangeBaseRepair["kind"],
  mate: string,
  change: string,
  related: string,
): { readonly label: string; readonly prompt: string } {
  switch (kind) {
    case "keep-work":
      return {
        label: `Ask ${mate} to keep the work`,
        prompt: `Start ${change} again from main and keep the work it holds from ${related}.`,
      };
    case "remove-work":
      return {
        label: `Ask ${mate} to take it out`,
        prompt: `Start ${change} again from main without the work from ${related}.`,
      };
    case "keep-base-work":
      return {
        label: `Ask ${mate} to keep its work`,
        prompt: `Start ${change} from main and keep the work it contains from ${related}.`,
      };
    case "take-out-held-work":
      return {
        label: `Rebuild without ${related}`,
        prompt: `Start ${change} again from main without the work from ${related}.`,
      };
    case "take-out-base-work":
      return {
        label: `Ask ${mate} to take it out`,
        prompt: `Take the work from ${related} out of ${change}.`,
      };
    case "keep-held-work":
      return {
        label: "Keep it as one Draft",
        prompt: `Keep ${change} as one Draft with ${related}: declare with describe-change combine that it combines ${related}, together with every Draft it already combines, so they are reviewed and accepted together.`,
      };
    case "bring-base-in":
      return {
        label: `Ask ${mate} to bring it in`,
        prompt: `Bring the newer accepted version of ${related} into ${change}.`,
      };
  }
}

/**
 * A receipt acknowledges the press once the change's Work holds the write (`reflected`); the
 * refreshed HQ read tells where the change stands. An accepted press whose Work can no longer be
 * followed (`unseen`: the data layer's `operationEnd` reads it unobserved) ends `unseen`: HQ took
 * it, and the change's own read says where it stands once HQ's link observes again. No clock
 * decides it.
 */
export function changeReviewReceipt(progress: OperationProgress, unseen = false) {
  switch (progress.stage) {
    case "refused":
      if (progress.code === "revision_moved") return { kind: "moved" as const };
      return progress.notSent === true
        ? { kind: "not-sent" as const, reason: progress.reason }
        : { kind: "refused" as const, reason: progress.reason };
    // HQ accepted it; the press holds until the change's Work holds the write.
    case "accepted":
      return unseen ? { kind: "unseen" as const } : { kind: "pending" as const };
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
