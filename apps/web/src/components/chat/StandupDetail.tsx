/**
 * A stand-up call opened: a row per service it builds — its state, the step
 * a running build is on, and how long each build took or has taken.
 */
import type { StandupReading } from "@t3tools/client-runtime/zerops/activity/standupReading";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import type { EnvironmentId } from "@t3tools/contracts";

import { useStandupReading } from "../../zerops/activity/useStandupReading";
import { BatchServiceRows, type BatchServiceRow } from "../zerops/operation/BatchServiceRows";
import { spanOf } from "./DetailRow";
import { standupRow } from "./standupBar.logic";

/** Its report says no steps of a service's build. */
const NO_STEPS: BatchServiceRow["steps"] = [];

function StandupRows({ reading }: { readonly reading: StandupReading | null }) {
  if (reading === null) return null;
  return (
    <BatchServiceRows
      aria-label="Each service"
      services={reading.rows.map((row) => ({
        ...standupRow(row),
        name: row.hostname,
        steps: NO_STEPS,
        time: row.startedAt === undefined ? null : spanOf(row.startedAt, row.endedAt ?? null),
      }))}
    />
  );
}

export function StandupDetail({
  operation,
  environmentId,
  turnRuns,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  /** Its turn runs: builds it ran on with are read as they stand. */
  readonly turnRuns: boolean;
}) {
  const reading = useStandupReading(operation, environmentId, turnRuns);
  return <StandupRows reading={reading} />;
}
