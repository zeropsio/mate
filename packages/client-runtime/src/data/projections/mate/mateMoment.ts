import type { PlacementValue } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqMateOverview } from "../hqMates.ts";
import { mateAttention, type MateProjectKey } from "../mateAttention.ts";
import { projectMateActivity } from "./mateActivity.ts";

const NO_LIMIT = { kind: "none" } as const;
const NO_STEP_WORDS = () => ({ words: "" });

/**
 * When a placed Mate last did something, wall ms: `ownMoment`, the Mate itself, as its row dates its
 * own line; `moment`, it or any of its crews, as its lists order it (`mateMomentOf`).
 */
export interface MateMoments {
  readonly moment: number | undefined;
  readonly ownMoment: number | undefined;
}

/**
 * `mate.activityAt` with its crews: the Mate's own moment (`mateOwnMomentOf`), or its crewmates'
 * newest finished words, or the start of a crew's working stretch while HQ's overview of it is live,
 * whichever is latest. A crew's words and a crew at work move its Mate in its lists as the Mate's
 * own would.
 */
export function mateMomentOf(
  read: ProjectionReads,
  key: MateProjectKey,
  mate: PlacementValue["mate"] | undefined,
): MateMoments {
  const ownMoment = mateOwnMomentOf(read, key, mate);
  const overview = read.derived(hqMateOverview, key);
  const crew = overview?.crew?.status === "applied" ? overview.crew : undefined;
  const working =
    overview?.presence.overview === "live"
      ? crew?.crews?.find(({ pulse }) => pulse.kind === "works")?.pulse.since
      : undefined;
  const moment = [crew?.said?.at, working].reduce<number | undefined>((latest, at) => {
    const parsed = at === undefined ? Number.NaN : Date.parse(at);
    return Number.isNaN(parsed) || (latest !== undefined && latest >= parsed) ? latest : parsed;
  }, ownMoment);
  return { moment, ownMoment };
}

/**
 * `mate.activityAt`: when a placed Mate itself last did something, as its row dates its own line.
 * A free automated Mate dates from its last task's end, none where it never had one; any other,
 * and one whose task's end is undated, from its conversation's last work as HQ relays it (its
 * attention and its overview), none where that conversation holds no work. Only facts HQ holds
 * decide it, so every surface reads the same moment whether or not this tab follows the Mate's own
 * link.
 */
function mateOwnMomentOf(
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
