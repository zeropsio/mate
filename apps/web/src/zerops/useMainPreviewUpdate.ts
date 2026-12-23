/**
 * A Mate's main preview's presses, its stage's: Hold, Keep it on the latest main and Update, each
 * one account operation (`mateStageWrite`), which its ⋯ menu (`stageMenuOffers`) and its pop's
 * Update both send. The Update is pressed through the account's press door (`operations.press`),
 * so every surface of that Mate draws the one press. HQ's answer is a press's end; after an Update its main preview says it builds,
 * and Behind main leaves once HQ no longer holds it behind. Until the answer the pop's Update says
 * it is updating and takes no second one; a refusal, or an answer lost, is said in its own words.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ActState } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { actView } from "./act";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";
import { useAccountDataOptional } from "./accountData";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";
import type { ZeropsWrite } from "./zeropsWrite";

/** A press on a Mate's stage: hold it where it is, keep it on the latest main, or update it once. */
export type StagePress = "hold" | "follow" | "update";

/** The operation a press on a Mate's stage sends: Update, or Hold and Follow setting `follows`. */
export function mateStageWrite(press: StagePress, projectId: string): ZeropsWrite {
  return press === "update"
    ? { kind: "update-mate-stage", projectId }
    : { kind: "set-mate-stage-follows", projectId, follows: press === "follow" };
}

export interface MainPreviewUpdate {
  readonly update: () => void;
  readonly updating: boolean;
  /** Why the last one failed; `null` when none did. */
  readonly trouble: string | null;
}

const WORDS = {
  label: "Update",
  working: "Updating…",
  waitsOn: "Mate's servers",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }: { readonly reason: string | null }) => reason ?? OPERATION_PRESS_REFUSED,
};

const NO_PRESS = Atom.make<ActState | null>(null);

/**
 * None to update before its Mate's project is known (`mateProjectId` undefined), nor outside an
 * account: a change's card also stands where the session is read without one (a turn's report).
 */
export function useMainPreviewUpdate(mateProjectId: string | undefined): MainPreviewUpdate {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const intent =
    mateProjectId === undefined || orgId === null
      ? undefined
      : ({ ...mateStageWrite("update", mateProjectId), orgId } as Parameters<
          NonNullable<typeof operations>["press"]
        >[0]);
  const key = intent === undefined ? null : JSON.stringify(intent);
  const act = useAtomValue(
    useMemo(
      () => (operations === null || intent === undefined ? NO_PRESS : operations.actOf(intent)),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the intent's body is its key
      [operations, key],
    ),
  );
  const view = actView(WORDS, act, 0);
  return {
    updating: view.busy,
    trouble: view.busy ? null : (view.failure ?? view.line),
    update: () => {
      if (view.busy || operations === null || intent === undefined) return;
      // Its state is the account's record of it; the promise says nothing more.
      void operations.press(intent).catch(() => undefined);
    },
  };
}
