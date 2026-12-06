/**
 * What a change's release lines read from its application, for its card and its sheet alike: the
 * next release HQ plans, that release's meter in production while it is on its way, and the
 * releases that ended (`carryingRelease`, `changeLiveRelease` turn them into one change's lines).
 */
import { releaseMeterOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { useMemo } from "react";

import { useAppsEnvironments } from "./projectFlows";
import { useAppWork } from "./useAppWork";
import { useAppReleaseEnded } from "./useZeropsChangeLandedEvents";

const NO_APPS: ReadonlyArray<string> = [];

export function useReleaseFacts(appId: string | null) {
  const work = useAppWork(appId);
  const release = work.answer?.release;
  const releasesEnded = useAppReleaseEnded(appId ?? undefined);
  // The next release's steps in production while it is on its way: a merged change's line measures it.
  const inFlight = release?.inFlight ?? null;
  const inFlightIds = useMemo(
    () => (inFlight === null || appId === null ? NO_APPS : [appId]),
    [inFlight, appId],
  );
  const environments = useAppsEnvironments(inFlightIds)[appId ?? ""]?.environments;
  const production = environments?.find((environment) => environment.tier === "production");
  const releaseMeter = useMemo(
    () => releaseMeterOf(production?.jobs ?? [], inFlight),
    [production?.jobs, inFlight],
  );
  return { work, release, releaseMeter, releasesEnded };
}
