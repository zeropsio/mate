/**
 * Current container status and latest lifecycle evidence for the open web Mate. HQ's link
 * (presence `online`) outranks the service's Zerops status: a linked Mate has no failed lifecycle.
 */
import type { ServiceStatus } from "../../zerops/platformStatus.ts";
import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import type { Projection } from "../store.ts";
import { readRestartRecovery, type RestartRecovery } from "../../zerops/restart.ts";
import { hqMateLink, hqMatePresence } from "./hqMates.ts";
import { placedMateDetailDemand } from "../families/hqMateDetail.ts";
import { mateHealth } from "./mateHealth.ts";
import { projectRestarts } from "./restartEvidence.ts";
import { sameValue } from "./equal.ts";
import { projectProcesses, type ProjectKey } from "./processes.ts";
import { projectStanding, type ProjectStanding } from "./projects.ts";
import type { MateStopStanding } from "./mate/index.ts";
import { mateStopStanding } from "./mate/mateState.ts";
import { mateStoppedBy, type MateStoppedBy } from "./mate/mateStoppedBy.ts";

export interface MateRecovery {
  readonly standing: ProjectStanding;
  readonly status: ServiceStatus | undefined;
  readonly process: ActivityProcess | undefined;
  readonly diskFull?: boolean;
  readonly lifecycle?: RestartRecovery | undefined;
  /** Where its computer stands in a stop and a start (`mateStopStanding`); absent while it runs. */
  readonly stop?: MateStopStanding | undefined;
  /**
   * Who stopped it, for its owner while `stop` is `stopped` (`mateStoppedBy`). `when` is its moment in a
   * sentence on the reader's clock ("at 2:14 PM"), which the web adds.
   */
  readonly stoppedBy?: (MateStoppedBy & { readonly when?: string }) | undefined;
}
export const mateRecovery: Projection<
  ProjectKey & { readonly serviceId: string | undefined },
  MateRecovery
> = {
  name: "mateRecovery",
  keyOf: ({ orgId, projectId, serviceId }) => `${orgId}/${projectId}/${serviceId ?? ""}`,
  derive: (read, key) => {
    const standing = read.derived(projectStanding, key);
    if (standing.kind === "denied" || standing.kind === "deleted")
      return { standing, status: undefined, process: undefined };
    const service = key.serviceId === undefined ? undefined : read.fact("service", key.serviceId);
    const process = projectProcesses
      .derive(read, key)
      .retained?.find(
        (process) =>
          key.serviceId !== undefined &&
          process.serviceStackIds.includes(key.serviceId) &&
          ["stack.restart", "stack.start", "stack.stop", "stack.deploy", "stack.create"].includes(
            process.actionName,
          ),
      );
    // The Mate's own last word on its disk, as HQ relays it on navigation (`mateHealth`): said here
    // while HQ no longer hears the Mate; one it hears says it in its own health banner.
    const { health, live } = read.derived(mateHealth, key);
    const diskFull =
      !live && health?.evidence.status === "strained" && health.evidence.resources.includes("disk");
    const status =
      standing.kind === "listed" && standing.project.status === "STOPPED"
        ? "STOPPED"
        : service?.kind === "known"
          ? service.value.status
          : undefined;
    const linked = read.derived(hqMatePresence, key)?.online === true;
    // Zerops says a status late: never of a Mate HQ holds linked now.
    const stop =
      read.derived(hqMateLink, key) === "live"
        ? undefined
        : mateStopStanding({
            project: standing.kind === "listed" ? standing.project : undefined,
            service: service?.kind === "known" ? service.value : undefined,
          });
    return {
      standing,
      status,
      ...(stop === undefined ? {} : { stop }),
      ...(stop === "stopped" ? { stoppedBy: mateStoppedBy(read, key) } : {}),
      lifecycle: readRestartRecovery(read.derived(projectRestarts, key), process, status, linked),
      process,
      diskFull,
    };
  },
  equals: sameValue,
  // Its health is read from its Mate's detail (`mateHealth`), held while its route is drawn.
  demand: (read, { projectId }) => placedMateDetailDemand(read, projectId),
};
