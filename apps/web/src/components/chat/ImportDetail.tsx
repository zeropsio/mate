/**
 * An import opened under its bar: a row per service it creates — its state's
 * mark, its name, its state and, failed, why under it — never "Failed." alone (`operationBar.logic`). A failed service the tool's result
 * gave no reason for takes the platform's, off the project's processes, read
 * only while one is wanted.
 */
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useProjectActivity } from "../../zerops/activity/useProjectActivity";
import { useZeropsTopology } from "../../zerops/useZeropsFeeds";
import { BatchServiceRows, type BatchServiceRow } from "../zerops/operation/BatchServiceRows";
import { importLines, operationLineRow, processReasons } from "./operationBar.logic";

/** An import says no steps of a service it creates. */
const NO_STEPS: BatchServiceRow["steps"] = [];

export function ImportDetail({
  operation,
  environmentId,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
}) {
  const told = useMemo(() => importLines(operation), [operation]);
  const wanting = told.some((line) => line.state === "failed" && line.reason === undefined);
  const topology = useZeropsTopology(wanting ? environmentId : null);
  const { processes } = useProjectActivity(wanting ? (topology?.project.id ?? null) : null);
  const lines = useMemo(() => {
    if (!wanting || topology === undefined || processes === undefined) return told;
    const serviceIds = new Map(
      topology.services.map((service) => [service.hostname, service.serviceId] as const),
    );
    return importLines(operation, processReasons(processes, serviceIds, operation.processIds));
  }, [operation, processes, told, topology, wanting]);
  return (
    <BatchServiceRows
      aria-label="Each service"
      services={lines.map((line) => ({ ...operationLineRow(line), steps: NO_STEPS }))}
    />
  );
}
