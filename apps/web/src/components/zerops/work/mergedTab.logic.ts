import type { AppWorkRead } from "@t3tools/client-runtime/data";
import {
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
  workReleaseReason,
} from "@t3tools/client-runtime/zerops";
import type { HqWork } from "@t3tools/shared/hqWork";

import { workActivity } from "./ActivityLine";
import type { WorkBarInput } from "./workBar.logic";

export type MergedAction = "put-live" | "release";

export interface MergedDelivery {
  readonly release: HqWork["release"] | undefined;
  readonly action: AppWorkRead["releaseAction"];
  readonly liveTag: string | null;
}

/** Release offers, refusals and in-flight work all belong to HQ's release answer. */
export function mergedBar(
  { release, action, liveTag }: MergedDelivery,
  empty: boolean,
): WorkBarInput<MergedAction> | null {
  if (empty || release === undefined) return null;
  if (release.inFlight !== null) {
    const activity = workActivity({
      busy: [{ kind: "release", tag: release.inFlight }],
      failed: [],
    });
    return { state: activity?.words ?? "", tone: "busy", activity, presses: [] };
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
