import { listWords } from "@t3tools/shared/listWords";
import type {
  AcceptChangeWish,
  ChangeLink,
  ChangeRevisionPin,
  HqChange,
  HqChangePress,
  StopBuildPin,
} from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import { changeReference } from "./baseNote.ts";
import { revisionKey } from "./model/handedChange.ts";
import type { ChangeReviewLook } from "./draftLook.ts";
import { isRecipeChange } from "./projectFlow.ts";

import type { OperationProgress } from "./operationProgress.ts";
import type { ChangeBasePress, ChangeBaseRepair } from "./standingTable.ts";

/** Stop names the accepted version for a Rebuild and the described revision for an Accept. */
export function stopPreviewBuildPin(
  build: HqChange["previewBuild"],
  described: ChangeRevisionPin | undefined,
): StopBuildPin | undefined {
  if (build === undefined) return undefined;
  const rebuilt = build.version === undefined ? undefined : { expectedVersion: build.version };
  const pin = build.origin === "rebuild" ? rebuilt : described;
  return pin === undefined ? undefined : { buildId: build.id, ...pin };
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
    (look.version === undefined ? undefined : { heads: look.heads, text: look.version.text });
  const described: ChangeRevisionPin | undefined =
    revision === undefined || Object.keys(revision.heads).length === 0
      ? undefined
      : { expectedHeads: revision.heads, expectedText: revision.text };
  // A recipe change pins its one head in the recipe repository.
  const recipeHead = isRecipeChange(change) ? (look.heads[RECIPE_REPO] ?? null) : undefined;
  const version = look.version === undefined ? undefined : { expectedVersion: look.version.number };
  switch (press) {
    case "review":
      return undefined;
    case "accept":
    case "accept-merge":
      return described === undefined
        ? undefined
        : {
            kind: "accept-revision" as const,
            ...described,
            wish: (press === "accept" ? "change" : "merge") as AcceptChangeWish,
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
    case "merge": {
      const pin = version ?? (recipeHead == null ? undefined : { expectedHead: recipeHead });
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
    case "ask-mate":
      return version === undefined ? undefined : { kind: "ask-mate" as const, ...version };
    // Its note is the person's, written where the press opens; HQ pins nothing else.
    case "send-back":
      return { kind: "send-back-draft" as const, note: "" };
    case "drop": {
      const kind = "close-reviewed-change" as const;
      if (change.acceptedVersion !== undefined) {
        return { kind, expectedVersion: change.acceptedVersion.number };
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

/** Ordered exactly as HQ offers each press. Each named Ask carries its own pin. */
export function changeReviewActions(
  change: HqChange,
  look: ChangeReviewLook,
): ReadonlyArray<ReviewAction> {
  const link = { appId: change.appId, number: change.number };
  return (look.row?.presses ?? []).flatMap<ReviewAction>((press) => {
    if (press === "review") return [reviewChangeVersion(look.version?.number)];
    const recipients =
      press === "ask"
        ? (change.mergeCandidates ?? []).filter((id) => id !== change.asked?.userId)
        : [undefined];
    return recipients.flatMap((id) => {
      const write = reviewWrite(press, change, look, id);
      return write === undefined ? [] : [{ press, write: { ...write, link } }];
    });
  });
}

/**
 * Merge and release: HQ's offered Accept and merge with the wish `live`, at the same pin; none
 * where HQ offers no Accept and merge.
 */
export function releaseActionOf(
  actions: ReadonlyArray<ReviewAction>,
): Extract<ReviewAction, { readonly write: unknown }> | undefined {
  const merge = actions.find((action) => action.press === "accept-merge");
  if (merge === undefined || !("write" in merge) || merge.write.kind !== "accept-revision")
    return undefined;
  const wish: AcceptChangeWish = "live";
  return { press: "accept-merge", write: { ...merge.write, wish } };
}

/**
 * The reply head's three Accept writes (product.md, One draft), each only while HQ offers it and
 * its pin is the revision `revision` (`revisionKey`) the reply saved: Accept, Accept and merge,
 * and Merge and release.
 */
export function replyHeadActions(
  change: HqChange,
  look: ChangeReviewLook,
  revision: string | undefined,
): {
  readonly accept?: Extract<ReviewAction, { readonly write: unknown }>;
  readonly "accept-merge"?: Extract<ReviewAction, { readonly write: unknown }>;
  readonly release?: Extract<ReviewAction, { readonly write: unknown }>;
} {
  const actions = changeReviewActions(change, look);
  const pinned = (action: ReviewAction | undefined) => {
    if (action === undefined || !("write" in action) || revision === undefined) return undefined;
    const write = action.write as {
      readonly expectedHeads?: Readonly<Record<string, string>>;
      readonly expectedText?: string;
    };
    return write.expectedHeads !== undefined &&
      write.expectedText !== undefined &&
      revisionKey(write.expectedHeads, write.expectedText) === revision
      ? action
      : undefined;
  };
  const accept = pinned(actions.find((action) => action.press === "accept"));
  const merge = pinned(actions.find((action) => action.press === "accept-merge"));
  const release = pinned(releaseActionOf(actions));
  return {
    ...(accept === undefined ? {} : { accept }),
    ...(merge === undefined ? {} : { "accept-merge": merge }),
    ...(release === undefined ? {} : { release }),
  };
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
    case "take-out-base-work":
    case "take-out-held-work":
      return {
        label: `Ask ${mate} to take it out`,
        prompt: `Take the work from ${related} out of ${change}.`,
      };
    case "build-on-held-work":
      return {
        label: `Ask ${mate} to build on ${related}`,
        prompt: `Build ${change} on the accepted version of ${related} as its base.`,
      };
    case "bring-base-in":
      return {
        label: `Ask ${mate} to bring it in`,
        prompt: `Bring the newer accepted version of ${related} into ${change}.`,
      };
  }
}

/** A receipt acknowledges the press. The refreshed HQ read tells where the change stands. */
export function changeReviewReceipt(progress: OperationProgress) {
  switch (progress.stage) {
    case "refused":
      if (progress.code === "revision_moved") return { kind: "moved" as const };
      return progress.notSent === true
        ? { kind: "not-sent" as const, reason: progress.reason }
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
