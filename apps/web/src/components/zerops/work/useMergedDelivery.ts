import { applicationEnvironments } from "@t3tools/client-runtime/zerops";

import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";

import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import type { mergedBar } from "./mergedTab.logic";

/** The Merged tab and its Stage window offer delivery from the same application facts. */
export function useMergedDelivery(
  groupId: string,
  { places, groupRead, groupFlow, flow, next }: ReturnType<typeof useApplicationPlaces>,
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
  return {
    production: groupRead === "unavailable" ? "unavailable" : groupFlow?.production.kind,
    liveTag:
      places.find(({ kind }) => kind === "production")?.addressVersion?.release ??
      flow?.releases.find(({ standing }) => standing === "live")?.tag,
    addable,
    release: next?.release,
  };
}
