import type { AppWorkRead } from "@t3tools/client-runtime/data";
import {
  releaseRunBy,
  sameCommit,
  stageStandings,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
  workReleaseReason,
  type FlowRelease,
} from "@t3tools/client-runtime/zerops";
import type { HqWork } from "@t3tools/shared/hqWork";

import { workReleaseActivity } from "./mergedStep.logic";
import type { WorkBarInput } from "./workBar.logic";
import type { WorkStageStanding } from "./workPlace.logic";

export type MergedAction = "put-live" | "release";

export interface MergedDelivery {
  readonly release: HqWork["release"] | undefined;
  readonly action: AppWorkRead["releaseAction"];
  readonly liveTag: string | null;
}

/** Release offers, refusals and in-flight work all belong to HQ's release answer. */
export function mergedBar({
  release,
  action,
  liveTag,
}: MergedDelivery): WorkBarInput<MergedAction> | null {
  if (release === undefined) return null;
  if (release.inFlight !== null) {
    const activity = workReleaseActivity({ tag: release.inFlight, outcome: "releasing" });
    return { state: "", tone: "busy", activity, presses: [] };
  }
  const state = liveTag === null ? WORK_PLACE_WORDS.first : WORK_PLACE_WORDS.release(liveTag);
  if (action === "put-live") {
    return {
      state,
      tone: "quiet",
      presses: [{ id: "put-live", action, label: WORK_PRESS_WORDS.first }],
    };
  }
  if (action === "release") {
    return {
      state,
      tone: "quiet",
      presses: [
        {
          id: "release",
          action,
          label:
            release.tag === null ? WORK_PRESS_WORDS.review : WORK_PRESS_WORDS.release(release.tag),
        },
      ],
    };
  }
  const reason = workReleaseReason(release.reason);
  return reason === undefined ? null : { state: reason, tone: "quiet", presses: [] };
}

/** Compare HQ's Stage deploys with the release the application's Work answer names as live. */
export function mergedStageStanding({
  stage,
  liveTag,
  releases,
}: {
  readonly stage: Parameters<typeof stageStandings>[0] | null | undefined;
  readonly liveTag: string | null;
  readonly releases?: ReadonlyArray<Pick<FlowRelease, "tag" | "entries" | "verdict">> | undefined;
}): WorkStageStanding | undefined {
  if (stage === null) return "none";
  if (stage === undefined) return undefined;
  const { runs, deploying, failed } = stageStandings(stage);
  if (failed.size > 0) return "failed";
  if (deploying.size > 0) return "building";

  const running = new Map<string, string>();
  for (const [service, commit] of runs) {
    if (commit !== undefined) running.set(service, commit);
  }
  if (running.size === 0) return undefined;
  if (liveTag === null) return "ahead";
  const production = releases?.find(({ tag }) => tag === liveTag);
  if (production === undefined) return undefined;
  if (releaseRunBy([production], running) === liveTag) return "same";
  return production.entries.some(({ service, commit }) => {
    const staged = running.get(service);
    return staged !== undefined && !sameCommit(staged, commit);
  })
    ? "ahead"
    : undefined;
}
