import {
  changePressWords,
  changeReviewActions,
  type ApplicationLadder,
} from "@t3tools/client-runtime/zerops";
import type { ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { HqChange } from "@t3tools/shared/hqChanges";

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
  const key = look.row?.phraseKey;
  const changeSide = change.standing?.change;
  const mainMoved =
    key === "mergeable" &&
    changeSide?.kind === "mergeable" &&
    changeSide.notes?.includes("main moved");
  const actions = changeReviewActions(change, look).filter(
    ({ press }) => press !== "rebuild" || mainMoved || key === "rebuild-failed",
  );
  const writes = actions.filter((action) => action.press !== "review");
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
