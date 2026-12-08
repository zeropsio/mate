/**
 * What a change's release lines read from its application, for its card and its sheet alike: the
 * next release HQ plans, that release's meter in production while it is on its way, and the
 * releases that ended (the work's moment, `changeWorkProcess`, and `changeLiveRelease` turn them
 * into one change's lines).
 */
import { releaseMeterOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { useMemo } from "react";

import { useProductionPlace } from "./projectFlows";
import { useAppWork } from "./useAppWork";
import { useAppReleaseEnded } from "./useZeropsChangeLandedEvents";

export function useReleaseFacts(appId: string | null) {
  const work = useAppWork(appId);
  const release = work.answer?.release;
  const releasesEnded = useAppReleaseEnded(appId ?? undefined);
  // The next release's steps in production while it is on its way: a merged change's line measures it.
  const inFlight = release?.inFlight ?? null;
  const production = useProductionPlace(inFlight === null ? null : appId);
  const releaseMeter = useMemo(
    () => releaseMeterOf(production?.jobs ?? [], inFlight),
    [production?.jobs, inFlight],
  );
  return { work, release, releaseMeter, releasesEnded };
}
