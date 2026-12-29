/**
 * A Stage's *Update*: builds it from its source's head now, one HQ write (`update-stage`) by the
 * Stage's environment name, pressed through the account's press door (`operations.press`). HQ's
 * answer is the press's end; its navigation then says the Stage builds, and Behind leaves once it
 * runs its source's head. Until then the row says that the Update waits, and what HQ left out of it.
 * A refusal, or an answer lost, is said in its own words. Each Stage's Update is its own press (the
 * press's subject names the Stage): one on its way holds only its own Stage, and a sheet or row
 * drawn again shows the same press.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ActState } from "@t3tools/client-runtime/data";
import { updateSaid } from "@t3tools/client-runtime/zerops/hq";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { actView } from "./act";
import { HQ_UNFOLLOWED, useAccountOperations } from "./accountOperations";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";
import { useAppsEnvironments } from "./projectFlows";
import { useAccountData } from "./ZeropsAccountData";

/** One Stage's Update: on its way, what HQ says of it once taken, or why its last one did not land. */
export type StageUpdateState =
  | { readonly kind: "updating" }
  | { readonly kind: "taken"; readonly words: string }
  | {
      readonly kind: "failed";
      readonly words: string;
      /** The change that holds it, to open its review from here. */
      readonly change?: number;
    };

export interface StageUpdates {
  readonly update: (environment: string) => void;
  /** Each Stage's Update on its way, or why its last one failed, by its environment name. */
  readonly stages: Readonly<Record<string, StageUpdateState>>;
}

const WORDS = {
  label: "Update",
  working: "Updating…",
  waitsOn: "Mate's servers",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }: { readonly reason: string | null }) => reason ?? OPERATION_PRESS_REFUSED,
};

const answerOf = (state: ActState | null) =>
  state?.stage === "done"
    ? (state.result as { readonly deploys: HqDeployAnswer | undefined } | undefined)?.deploys
    : undefined;

/**
 * A Stage's Update as its press stands: on its way, taken with HQ's words for it (`updateSaid`, by
 * the application's `rollouts`, `others` those of its other Stages' Updates), or its failure or
 * lost answer in words.
 */
export function stageUpdateOf(
  state: ActState | null,
  rollouts?: Parameters<typeof updateSaid>[1],
  others?: ReadonlyArray<string>,
): StageUpdateState | undefined {
  if (state?.stage === "done") {
    const words = updateSaid(answerOf(state), rollouts, others);
    return words === undefined ? undefined : { kind: "taken", words };
  }
  const view = actView(WORDS, state, 0);
  if (view.busy) return { kind: "updating" };
  const words = view.failure ?? view.line;
  if (words === null) return undefined;
  return state?.stage === "failed" && state.change !== undefined
    ? { kind: "failed", words, change: state.change }
    : { kind: "failed", words };
}

const NONE = Atom.make<Readonly<Record<string, ActState | null>>>({});

/** `environments`: the Stages of application `appId` the page shows, by environment name. */
export function useStageUpdate(appId: string, environments: ReadonlyArray<string>): StageUpdates {
  const operations = useAccountOperations();
  const { orgId } = useAccountData();
  const intentOf = (name: string) =>
    ({ kind: "update-stage", orgId: orgId ?? "", appId, name }) as const;
  const key = environments.join("\n");
  const acts = useAtomValue(
    useMemo(
      () =>
        orgId === null
          ? NONE
          : Atom.make((get) =>
              Object.fromEntries(
                environments.map((name) => [name, get(operations.actOf(intentOf(name)))]),
              ),
            ),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the names are the key's
      [operations, orgId, appId, key],
    ),
  );
  const { rollouts } = useAppsEnvironments([appId])[appId] ?? {};
  const stages: Record<string, StageUpdateState> = {};
  for (const [name, act] of Object.entries(acts)) {
    const others = Object.values(acts).flatMap((other) => {
      const id = other === act ? undefined : answerOf(other)?.rollout;
      return id === undefined ? [] : [id];
    });
    const stage = stageUpdateOf(act, rollouts, others);
    if (stage !== undefined) stages[name] = stage;
  }
  return {
    stages,
    update: (environment) => {
      if (orgId === null || stages[environment]?.kind === "updating") return;
      // Its state is the account's record of it; the promise says nothing more.
      void operations.press(intentOf(environment)).catch(() => undefined);
    },
  };
}
