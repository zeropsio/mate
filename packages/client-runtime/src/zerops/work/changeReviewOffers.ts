import type { HqChange, HqChangePress } from "@t3tools/shared/hqChanges";
import type { HqWorkRow, HqWorkVerdict } from "@t3tools/shared/hqWork";

import {
  changePressWords,
  type ApplicationLadder,
  type PressContext,
} from "../applicationLadder.ts";
import { changeReviewActions } from "../changeAct.ts";
import type { ChangeReviewLook } from "../draftLook.ts";

/** The current Work answer can advance before the pinned revision read does. */
export function workRevisionInProgress(
  standing: HqChange["standing"] | undefined,
  work?: {
    readonly state?: HqWorkVerdict["state"] | undefined;
    readonly ask?: HqWorkRow["ask"] | undefined;
    readonly mine?: boolean | undefined;
  },
) {
  return (
    standing?.draft?.kind === "working" ||
    (standing?.change?.kind === "newer-work" && standing.draft?.kind !== "ready") ||
    (work?.state === "making" &&
      work.ask === null &&
      work.mine === true &&
      standing?.draft?.kind === "ready")
  );
}

/** The pinned writes that Review and Work offer, in HQ's order and in the reader's words. */
export function changeReviewWriteOffers(
  change: HqChange,
  look: ChangeReviewLook,
  {
    ladder,
    mateName,
    nameOf,
  }: {
    readonly ladder?: ApplicationLadder | undefined;
    readonly mateName: string;
    readonly nameOf: (userId: string) => string | undefined;
  },
) {
  const writes = changeReviewActions(change, look).filter((action) => action.press !== "review");
  const firstAccept = firstAcceptOf(writes.map(({ press }) => press));
  return {
    firstAccept,
    writes: writes.map((action) => ({
      ...offeredPressWords(action.press, firstAccept, {
        ...ladder,
        repo: change.repo,
        mergeRoute: change.mergeRoute,
        mateName,
        mergerName:
          action.write.kind === "ask-version-merge"
            ? (nameOf(action.write.userId) ?? "a teammate")
            : undefined,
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
