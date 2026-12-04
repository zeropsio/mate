import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWorkRow, HqWorkVerdict } from "@t3tools/shared/hqWork";

import { changePressWords, type ApplicationLadder } from "../applicationLadder.ts";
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
    busy,
    ladder,
    mateName,
    nameOf,
    revising = workRevisionInProgress(change.standing),
  }: {
    readonly busy?: HqWorkRow["busy"] | undefined;
    readonly ladder?: ApplicationLadder | undefined;
    readonly mateName: string;
    readonly nameOf: (userId: string) => string | undefined;
    readonly revising?: boolean;
  },
) {
  const actions = changeReviewActions(change, look);
  const canAcceptRevision = !revising && busy?.includes("preview") !== true;
  const writes = actions
    .filter((action) => action.press !== "review")
    .filter(({ write }) => canAcceptRevision || write.kind !== "accept-revision");
  const firstAccept = writes.find(
    ({ press }) => press === "accept" || press === "accept-merge",
  )?.press;
  return {
    firstAccept,
    writes: writes.map((action) => ({
      ...changePressWords(
        action.press === "accept" && firstAccept === "accept-merge" ? "accept-only" : action.press,
        {
          ...ladder,
          repo: change.repo,
          mergeRoute: change.mergeRoute,
          mateName,
          mergerName:
            action.write.kind === "ask-version-merge"
              ? (nameOf(action.write.userId) ?? "a teammate")
              : undefined,
        },
      ),
      ...action,
    })),
  };
}
