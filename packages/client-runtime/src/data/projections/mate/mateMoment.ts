import type { PlacementValue } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqMateOverview } from "../hqMates.ts";
import { mateAttention, type MateProjectKey } from "../mateAttention.ts";
import { projectMateActivity } from "./mateActivity.ts";

const NO_LIMIT = { kind: "none" } as const;
const NO_STEP_WORDS = () => ({ words: "" });

/**
 * `mate.activityAt`: when a placed Mate last did something, as its row dates it and its lists
 * order it. A free automated Mate dates from its last task's end, none where it never had one; any
 * other, and one whose task's end is undated, from its conversation's last work as HQ relays it
 * (its attention and its overview), none where that conversation holds no work. Only facts HQ holds
 * decide it, so every surface reads the
 * same moment whether or not this tab follows the Mate's own link.
 */
export function mateMomentOf(
  read: ProjectionReads,
  key: MateProjectKey,
  mate: PlacementValue["mate"] | undefined,
): number | undefined {
  if (mate?.automated === true && (mate.task == null || mate.task.ended !== undefined)) {
    if (mate.task == null) return undefined;
    if (mate.task.endedAt !== undefined) return Date.parse(mate.task.endedAt);
  }
  const activity = projectMateActivity({
    attention: read.derived(mateAttention, key),
    overview: read.derived(hqMateOverview, key),
    shell: null,
    followed: false,
    visitedAt: undefined,
    nowMs: 0,
    limit: NO_LIMIT,
    liveStepWords: NO_STEP_WORDS,
  });
  if (activity?.hasWork !== true) return undefined;
  const at = Date.parse(activity.at);
  return Number.isNaN(at) ? undefined : at;
}
