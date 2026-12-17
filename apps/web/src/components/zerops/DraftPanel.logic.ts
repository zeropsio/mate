import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { LinkedChangeState } from "~/zerops/useLinkedChange";

export interface DraftPaneFace {
  /** The Draft's address its pane frames. */
  readonly frame: AppAddress | undefined;
  readonly line: string | undefined;
  readonly reload: boolean;
  readonly acceptedVersion?: number;
}

/** The pane over a change neither of HQ's lists holds: HQ's own read of it. */
export function unheldDraftFace(read: LinkedChangeState): DraftPaneFace {
  return {
    frame: undefined,
    line:
      read.kind === "gone"
        ? "This draft no longer exists."
        : read.kind === "refused" || read.kind === "unavailable"
          ? read.reason
          : "Reading this draft…",
    reload: false,
  };
}
