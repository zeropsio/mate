import { OrchestrationProjectionSnapshotQueryLive } from "./Layers/ProjectionSnapshotQuery.ts";

// V1 is read only: the shell snapshot over the projection tables. Nothing dispatches a command.
export const OrchestrationLayerLive = OrchestrationProjectionSnapshotQueryLive;
