import type {
  ChangeLink,
  ChangeRevisionPin,
  HqChange,
  HqChangePress,
  StopBuildPin,
} from "@t3tools/shared/hqChanges";
import { changeReference } from "./baseNote.ts";
import type { ChangeReviewLook } from "./draftLook.ts";

import type { OperationProgress } from "./operationProgress.ts";
import type { ChangeBasePress, ChangeBaseRepair } from "./standingTable.ts";

export const askMateLabel = (mateName: string) => `Ask ${mateName} to merge main into it` as const;

export const rebuildPreviewWords = {
  label: "Try on today's main",
  sentence: "Builds this version again on today's main. Merge does not need it.",
} as const;

export function stopPreviewSentence(version: number | undefined): string {
  return version === undefined
    ? "Stops putting it on the Preview. The draft stays."
    : `Stops putting it on the Preview. The Preview keeps version ${version}.`;
}

export function askToMergeWords<Name extends string>(name: Name) {
  return {
    label: `Ask ${name} to merge` as const,
    consequence: `Puts it in ${name}'s For you.`,
  };
}

/** Stop names the accepted version for a Rebuild and the described revision for other builds. */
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
    case "accept-merge":
      return described === undefined
        ? undefined
        : {
            kind: "accept-revision" as const,
            ...described,
            wish: press === "accept" ? ("change" as const) : ("merge" as const),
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
    case "ask-mate":
      return version === undefined ? undefined : { kind: "ask-mate" as const, ...version };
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
  const link = { appId: change.appId, repo: change.repo, number: change.number };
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

/** Route one press to the change's conversation or to the base's review. */
export function actOnBasePress(
  change: Pick<HqChange, "appId" | "repo" | "number" | "mateProjectId">,
  press: ChangeBasePress,
  to: {
    readonly mate: string;
    readonly title: string;
    readonly titleOf: (number: number) => string | undefined;
    readonly askMate: (mateProjectId: string, prompt: string, link: ChangeLink) => void;
    readonly view: (link: ChangeLink) => void;
  },
): void {
  const link = { appId: change.appId, repo: change.repo, number: change.number };
  if (press.kind === "view-base") return to.view({ ...link, number: press.number });
  const related =
    press.number === undefined ? "its base" : changeReference(press.number, to.titleOf);
  const { prompt } = baseRepairWords(press.kind, to.mate, to.title, related);
  to.askMate(change.mateProjectId, prompt, link);
}

export function baseRepairWords(
  kind: ChangeBaseRepair["kind"],
  mate: string,
  change: string,
  related: string,
): { readonly label: string; readonly prompt: string } {
  switch (kind) {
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
