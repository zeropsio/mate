/** Retained archives, and each Mate's read failure on its own; unknown never means no archived chats. */
import type { EnvironmentId } from "@t3tools/contracts";
import type { ArchivedSnapshotEntry } from "../../state/archivedThreads.ts";
import { archiveScope } from "../families/mateArchive.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

interface ArchiveKey {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  readonly connectedIds: ReadonlyArray<EnvironmentId>;
}
export interface ArchiveReading {
  readonly snapshots: ReadonlyArray<ArchivedSnapshotEntry>;
  /** Each Mate whose archive read failed. A Mate not connected is not read, so never one. */
  readonly failures: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly message: string;
  }>;
  /** A connected Mate's archive is still being read. */
  readonly isLoading: boolean;
}
export const mateArchive: Projection<ArchiveKey, ArchiveReading> = {
  name: "mateArchive",
  keyOf: (key) => JSON.stringify([key.environmentIds, key.connectedIds]),
  derive: (read, key) => {
    const snapshots: ArchivedSnapshotEntry[] = [];
    const failures: ArchiveReading["failures"][number][] = [];
    let isLoading = false;
    for (const environmentId of key.environmentIds) {
      const stream = read.stream(archiveScope(environmentId));
      const fact = read.fact("mateArchive", environmentId);
      const connected = key.connectedIds.includes(environmentId);
      if (fact.kind === "known")
        snapshots.push({
          environmentId,
          snapshot: {
            ...fact.value,
            threads: fact.value.threads.filter((thread) => thread.crew === undefined),
          },
        });
      // A released stream keeps its last fault; only a connected Mate's refusal stands.
      if (connected && stream.fault !== null)
        failures.push({ environmentId, message: stream.fault.message });
      isLoading ||= connected && ["idle", "connecting", "baselining"].includes(stream.phase);
    }
    return { snapshots, failures, isLoading };
  },
  equals: sameValue,
};
