import { Schema } from "effect";
import { listWords } from "@t3tools/shared/listWords";
import {
  type ChangeLink,
  type HqChange,
  type HqChangePress,
  changeLandings,
} from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

import { changeReference } from "./baseNote.ts";
import { isRecipeChange } from "./projectFlow.ts";

import type { OperationProgress } from "./operationProgress.ts";
import type { ChangeBasePress, ChangeBaseRepair } from "./standingTable.ts";

import { wordsOfChange, type ChangeContext } from "./changeWords.ts";

const buildId = Schema.is(Schema.String.check(Schema.isUUID()));
const NOBODY: ReadonlyArray<string> = [];

type OfferedRecord = Pick<
  HqChange,
  "appId" | "number" | "said" | "mateWork" | "next" | "previewBuild"
> &
  Parameters<typeof changeLandings>[0];
interface OfferedView {
  readonly title: string;
  readonly version: { readonly number: number } | undefined;
  readonly heads?: Readonly<Record<string, string>>;
}

function offeredChange(
  press: Exclude<HqChangePress, "review">,
  change: OfferedRecord,
  look: OfferedView,
) {
  switch (press) {
    case "accept":
    case "accept-merge":
    case "force-merge":
      return {
        kind: "accept-revision",
        wish: press === "accept" ? "change" : press === "force-merge" ? "force" : "merge",
      } as const;
    case "not-now":
      return { kind: "stop-automatic-merge" } as const;
    case "try-again":
      return { kind: "resume-draft-rule" } as const;
    case "stop":
      return change.previewBuild && buildId(change.previewBuild.id)
        ? ({ kind: "stop-preview-build", buildId: change.previewBuild.id } as const)
        : undefined;
    case "rebuild":
      return { kind: "rebuild-version" } as const;
    case "rebuild-merge":
      return { kind: "rebuild-version", wish: "merge" } as const;
    case "merge":
      if (isRecipeChange(change))
        return {
          kind: "merge-reviewed-change",
          variant: "setup",
          head: look.heads?.[RECIPE_REPO] ?? null,
        } as const;
      return (
        look.version &&
        ({ kind: "merge-reviewed-change", variant: "code", version: look.version.number } as const)
      );
    case "ask":
      return { kind: "ask-version-merge", userIds: NOBODY } as const;
    case "take-back":
      return { kind: "take-back-version-merge-ask" } as const;
    case "decline-ask":
      return { kind: "decline-version-merge-ask" } as const;
    case "send-back":
      return { kind: "send-back-draft" } as {
        readonly kind: "send-back-draft";
        readonly note?: string;
      };
    case "drop": {
      const picture = change.said?.drop;
      if (!picture) return;
      const landed =
        change.said?.facts.landed ??
        change.said?.besideFacts?.landed ??
        changeLandings(change).map(({ repo }) => repo);
      return {
        kind: "close-reviewed-change",
        endTask: picture.endTask,
        picture,
        landed: landed.toSorted(),
        title: look.title,
      } as const;
    }
  }
}

type WritePress = Exclude<HqChangePress, "review">;
export type ReviewAction =
  | { readonly press: "review"; readonly version: number | undefined }
  | { readonly press: WritePress; readonly held: string }
  | {
      readonly press: WritePress;
      readonly write: NonNullable<ReturnType<typeof offeredChange>> & {
        readonly link: ChangeLink;
        readonly basis: string;
      };
    };

function reviewChangeVersion(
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
  return people.length === 0 ||
    people.length > 200 ||
    people.some((id) => !id.trim() || id.length > 255)
    ? undefined
    : { ...action, write: { ...action.write, userIds: people } };
}

/** Ordered exactly as HQ offers each press. */
export function changeReviewActions(
  change: OfferedRecord,
  look: OfferedView,
  context?: ChangeContext,
): ReadonlyArray<ReviewAction> {
  const link = { appId: change.appId, number: change.number };
  const reading = wordsOfChange(
    change,
    context ?? { reader: "", mate: "Mate", person: () => undefined, now: 0 },
  );
  return (reading?.may ?? []).flatMap<ReviewAction>((offer) => {
    const press = offer.act;
    if (press === "review") return [reviewChangeVersion(look.version?.number)];
    if ("not" in offer) return [{ press, held: offer.line }];
    const write = offeredChange(press, change, look);
    return write === undefined ? [] : [{ press, write: { ...write, link, basis: offer.basis } }];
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
