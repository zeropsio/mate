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
import { containerFailed } from "../../zerops/platformStatus.ts";
import { hqWritesAway } from "./hqLink.ts";
import { placedMate, projectContainers } from "./mate/mateContainers.ts";
import { hqOperationOf, operationStandsOpen, type HqOperationStanding } from "./hqOperation.ts";
import { mateProjectChangeOf } from "./mateProjectChange.ts";

const MATE_RESTART = "mate_restart";

/** How the restart HQ shows on a project stands, for the person HQ read it for. */
export function mateRestartOf(project: {
  readonly hq?: { readonly operation?: HqOperation | undefined } | undefined;
}): HqOperationStanding {
  const restart = hqOperationOf(project.hq?.operation, MATE_RESTART);
  // HQ retains the last restart on the project. Its End press closes a waiting restart.
  return restart.kind === "failed" && restart.failure.code === "ended" ? { kind: "none" } : restart;
}

/** Whether HQ has the Mate's computer in hand, so nothing else may start it again. */
export const hqHoldsRestart = (operation: HqOperation | undefined): boolean =>
  operationStandsOpen(mateRestartOf({ hq: { operation } })) ||
  operationStandsOpen(mateProjectChangeOf(operation)?.standing);

/**
 * Whether HQ is known to hold no Mate for the project, so its restart goes to Zerops past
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

/**
 * Whether a restart goes to Zerops and not through HQ: HQ holds no Mate for the project, or the
 * computer stands and HQ is away or knows another one. A failed one waits for HQ, which stops and
 * starts it.
 */
export const mateRestartsAtZerops: Projection<
  { readonly orgId: string; readonly projectId: string; readonly serviceId: string },
  boolean
> = {
  name: "mateRestartsAtZerops",
  keyOf: ({ orgId, projectId, serviceId }) => `${orgId}/${projectId}/${serviceId}`,
  derive: (read, { orgId, projectId, serviceId }) => {
    if (read.derived(mateOutsideHq, { orgId, projectId })) return true;
    const key = { orgId, projectId };
    const container = read
      .derived(projectContainers, key)
      .services?.find(({ id }) => id === serviceId);
    if (container === undefined || containerFailed(container.status)) return false;
    const placed = read.fact("placement", projectId);
    if (placed.kind === "known" && hqHoldsRestart(placed.value.operation)) return false;
    return (
      read.derived(hqWritesAway, orgId) !== null || placedMate(read, key)?.serviceId !== serviceId
    );
  },
  equals: Object.is,
};
