import { applicationEnvironments } from "@t3tools/client-runtime/zerops";

import { useAppWork } from "~/zerops/useAppWork";
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";

import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import type { mergedBar } from "./mergedTab.logic";

/** The Merged tab and its Stage window offer delivery from the same application facts. */
export function useMergedDelivery(
  groupId: string,
  { groupRead, groupFlow, flow, next }: ReturnType<typeof useApplicationPlaces>,
): Parameters<typeof mergedBar>[0] & {
  readonly release: NonNullable<typeof next>["release"] | undefined;
} {
  const factsOf = useApplicationEnvironmentFacts();
  const { addable } = applicationEnvironments(
    factsOf(
      groupId,
      flow === undefined ? undefined : { ...flow, environments: flow.environmentInputs },
    ),
  );
  const work = useAppWork(groupId);
  return {
    production: groupRead === "unavailable" ? "unavailable" : groupFlow?.production.kind,
    liveTag: work.answer?.live?.tag,
    carriedCount: work.answer?.release.carries?.length,
    addable: { ...addable, production: work.releaseAction === "put-live" },
    release: next?.release,
  };
}
