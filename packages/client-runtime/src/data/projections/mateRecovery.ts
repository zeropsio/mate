/**
 * Current container status and latest lifecycle evidence for the open web Mate. HQ's link
 * (presence `online`) outranks the service's Zerops status: a linked Mate has no failed lifecycle.
 */
import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import type { Projection } from "../store.ts";
import { usageOwnerOf, usageScope } from "../families/usage.ts";
import { readRestartRecovery, type RestartRecovery } from "../../zerops/restart.ts";
import { hqMatePresence } from "./hqMates.ts";
import { projectRestarts } from "./restartEvidence.ts";
import { sameValue } from "./equal.ts";
import { projectProcesses, type ProjectKey } from "./processes.ts";
import { projectStanding, type ProjectStanding } from "./projects.ts";
import type { MateStopStanding } from "./mate/index.ts";
import { mateStopStanding } from "./mate/mateState.ts";

export interface MateRecovery {
  readonly standing: ProjectStanding;
  readonly status: string | undefined;
  readonly process: ActivityProcess | undefined;
  readonly diskFull?: boolean;
  readonly lifecycle?: RestartRecovery | undefined;
  /** Where its computer stands in a stop and a start (`mateStopStanding`); absent while it runs. */
  readonly stop?: MateStopStanding | undefined;
}
export const mateRecovery: Projection<
  ProjectKey & { readonly serviceId: string | undefined },
  MateRecovery
> = {
  name: "mateRecovery",
  keyOf: ({ orgId, projectId, serviceId }) => `${orgId}/${projectId}/${serviceId ?? ""}`,
  derive: (read, key) => {
    const standing = projectStanding.derive(read, key);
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
    const usage = usageScope(key.orgId, usageOwnerOf(key.orgId, key.projectId));
    const diskFull = read.members(usage).ids.some((id) => {
      const fact = read.fact("usage", id);
      if (fact.kind !== "known" || fact.value.serviceId !== key.serviceId) return false;
      const disk = fact.value.diskGBytes;
      return disk !== null && disk.limit > 0 && disk.used >= disk.limit;
    });
    const status =
      standing.kind === "listed" && standing.project.status === "STOPPED"
        ? "STOPPED"
        : service?.kind === "known"
          ? service.value.status
          : undefined;
    const linked = hqMatePresence.derive(read, key)?.online === true;
    const stop = mateStopStanding({
      project: standing.kind === "listed" ? standing.project : undefined,
      service: service?.kind === "known" ? service.value : undefined,
    });
    return {
      standing,
      status,
      ...(stop === undefined ? {} : { stop }),
      lifecycle: readRestartRecovery(projectRestarts.derive(read, key), process, status, linked),
      process,
      diskFull,
    };
  },
  equals: sameValue,
};
