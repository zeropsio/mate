import type { HqChange, HqChangePress } from "@t3tools/shared/hqChanges";

import { changePressWords, changeUsesGithub, type PressContext } from "../applicationLadder.ts";
import { changeReviewActions, type ReviewAction } from "../changeAct.ts";
import type { ChangeReviewLook } from "../draftLook.ts";

/**
 * Whether HQ says a newer revision of the change is being worked on: its Draft not described yet,
 * or newer work over an accepted version that stands no ready Draft. HQ's standing alone answers:
 * its Work row's `making` holds for every Draft it stands, ready ones too, so an Accept HQ asks
 * nobody for (a setup change its Draft brings, a reader HQ offers none) is no revision at work.
 */
export function workRevisionInProgress(standing: HqChange["standing"] | undefined) {
  return (
    standing?.draft?.kind === "working" ||
    (standing?.change?.kind === "newer-work" && standing.draft?.kind !== "ready")
  );
}

/** Asking for the merge: the card draws it with its people, a Needs you row its Not now; no list of presses does. */
const MERGE_ASK_PRESSES: ReadonlySet<HqChangePress> = new Set(["ask", "take-back", "decline-ask"]);

/** HQ's presses on asking for its merge, for the card's own people (`mergeAskOf`). */
export const mergeAskPressesOf = (look: ChangeReviewLook): ReadonlyArray<HqChangePress> =>
  (look.row?.presses ?? []).filter((press) => MERGE_ASK_PRESSES.has(press));

/** The pinned writes that Review and Work offer, in HQ's order and in the reader's words. */
export function changeReviewWriteOffers(
  change: HqChange,
  look: ChangeReviewLook,
  {
    ladder,
    mateName,
  }: {
    readonly ladder?: Pick<PressContext, "mainStages"> | undefined;
    readonly mateName: string;
  },
) {
  const writes = changeReviewActions(change, look).filter(
    (action): action is Extract<ReviewAction, { readonly write: unknown }> =>
      "write" in action && !MERGE_ASK_PRESSES.has(action.press),
  );
  const firstAccept = firstAcceptOf(writes.map(({ press }) => press));
  return {
    firstAccept,
    writes: writes.map((action) => ({
      ...offeredPressWords(action.press, firstAccept, {
        ...ladder,
        github: changeUsesGithub(change),
        mateName,
      }),
      ...action,
    })),
  };
}

/** The first Accept HQ offers among its presses, Accept or Accept and merge, in HQ's order. */
export function firstAcceptOf(
  presses: ReadonlyArray<HqChangePress>,
): "accept" | "accept-merge" | undefined {
  return presses.find(
    (press): press is "accept" | "accept-merge" => press === "accept" || press === "accept-merge",
  );
}

/** A press HQ offers in its words; Accept beside an Accept and merge HQ puts first is Accept only. */
export function offeredPressWords(
  press: HqChangePress,
  firstAccept: "accept" | "accept-merge" | undefined,
  context: PressContext,
) {
  return changePressWords(
    press === "accept" && firstAccept === "accept-merge" ? "accept-only" : press,
    context,
  );
}
