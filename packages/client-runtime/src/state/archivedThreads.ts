import { EnvironmentId, type OrchestrationShellSnapshot } from "@t3tools/contracts";

export interface ArchivedSnapshotEntry {
  readonly environmentId: EnvironmentId;
  readonly snapshot: OrchestrationShellSnapshot;
}
