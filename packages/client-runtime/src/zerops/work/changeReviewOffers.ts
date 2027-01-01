import type { HqChange, HqChangePress } from "@t3tools/shared/hqChanges";

import { changePressWords, changeUsesGithub, type PressContext } from "../applicationLadder.ts";
import { changeReviewActions } from "../changeAct.ts";
import type { ChangeReviewLook } from "../draftLook.ts";

export function changeButtons(
  change: HqChange,
  look: ChangeReviewLook,
  context: Parameters<typeof changeReviewActions>[2] & {
    readonly ladder?: Pick<PressContext, "mainStages"> | undefined;
  },
) {
  const actions = changeReviewActions(change, look, context);
  const firstAccept = actions.find(
    ({ press }) => press === "accept" || press === "accept-merge",
  )?.press;
  const buttons = actions.flatMap((action) =>
    action.press === "review"
      ? []
      : [
          {
            ...offeredPressWords(action.press, firstAccept, {
              ...context.ladder,
              github: changeUsesGithub(change),
              mateName: context.mate,
            }),
            ...action,
          },
        ],
  );
  return {
    firstAccept,
    buttons,
    writes: buttons
      .filter((action) => "write" in action)
      .filter((action) => action.press !== "ask" && action.press !== "take-back"),
  };
}

/** A press HQ offers in its words; Accept beside an Accept and merge HQ puts first is Accept only. */
export function offeredPressWords(
  press: HqChangePress,
  firstAccept: HqChangePress | undefined,
  context: PressContext,
) {
  return changePressWords(
    press === "accept" && firstAccept === "accept-merge" ? "accept-only" : press,
    context,
  );
}
