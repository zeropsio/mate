import type { ProviderUsageLimitsUpdate, ServerProvider } from "@t3tools/contracts";
import type { ReadState } from "@t3tools/shared/readState";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";
import type { ProviderMaintenanceCapabilities } from "../providerMaintenance.ts";

export interface ServerProviderShape {
  /**
   * Ownership-derived update capabilities. Cached between reads; pass
   * `{ fresh: true }` before executing an update so it never trusts a
   * resolution older than the click.
   */
  readonly resolveMaintenance: (options?: {
    readonly fresh?: boolean;
  }) => Effect.Effect<ProviderMaintenanceCapabilities>;
  readonly getSnapshot: Effect.Effect<ServerProvider>;
  /** The initial read's outcome, held across refreshes. An answer follows its snapshot write. */
  readonly probe: Effect.Effect<ReadState>;
  readonly probeChanges: Stream.Stream<ReadState>;
  readonly refresh: Effect.Effect<ServerProvider>;
  /**
   * Offer the answer the last run kept, before the boot's first read. Taken only by an agent that
   * can tell whether its files changed since; it then answers without starting the agent's CLI.
   */
  readonly keep?: (kept: ServerProvider) => Effect.Effect<void>;
  readonly streamChanges: Stream.Stream<ServerProvider>;
  /**
   * Fold a runtime rate-limit update into the published snapshot without
   * waiting for the next status probe. Sparse: windows merge by id and an
   * update with no usable window leaves the snapshot untouched.
   */
  readonly applyUsageLimits: (
    update: ProviderUsageLimitsUpdate & { readonly checkedAt: string },
  ) => Effect.Effect<void>;
}
