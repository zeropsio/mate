/**
 * How a Mate's restart by HQ stands: the one answer its row, card and menu render. HQ runs it as
 * `mate_restart` (`mate-hq spec/protocol.md` S13d) and shows it on the project in navigation, to
 * every device, while it runs and after a failure, until the next start on the project.
 *
 * Pure: no network (rule R1).
 *
 * @module data/projections/mateRestart
 */
import type { HqOperation } from "../../zerops/hq/client.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import type { Projection } from "../store.ts";
import { hqOperationOf, type HqOperationStanding } from "./hqOperation.ts";

const MATE_RESTART = "mate_restart";

/** How the restart HQ shows on a project stands, for the person HQ read it for. */
export function mateRestartOf(project: {
  readonly hq?: { readonly operation?: HqOperation | undefined } | undefined;
}): HqOperationStanding {
  const restart = hqOperationOf(project.hq?.operation, MATE_RESTART);
  // HQ retains the last restart on the project. Its End press closes a waiting restart.
  return restart.kind === "failed" && restart.failure.code === "ended" ? { kind: "none" } : restart;
}

/**
 * Whether HQ is known to hold no Mate for the project, which alone lets a restart go to Zerops past
 * HQ. While its placements are unread the answer is no: HQ is asked, and answers for itself.
 */
export const mateOutsideHq: Projection<
  { readonly orgId: string; readonly projectId: string },
  boolean
> = {
  name: "mateOutsideHq",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const scope = placementsScope(orgId);
    if (read.coverage(scope) !== "complete") return false;
    if (!read.members(scope).ids.includes(projectId)) return true;
    const placement = read.fact("placement", projectId);
    return placement.kind === "known" && placement.value.mate == null;
  },
  equals: Object.is,
};
