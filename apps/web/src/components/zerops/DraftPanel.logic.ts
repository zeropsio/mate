import { reviewAddresses, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { draftDisposition } from "@t3tools/client-runtime/zerops/draftLook";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { LinkedChangeState } from "~/zerops/useLinkedChange";

export interface DraftPaneFace {
  readonly frame: string | undefined;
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

/** When the draft is accepted, its pane can open the part's Preview. */
export function draftPaneHandover(
  disposition: ReturnType<typeof draftDisposition>,
  addresses: ReadonlyArray<AppAddress>,
  change: Pick<HqChange, "mateProjectId" | "repo" | "number">,
  version: { readonly number: number } | undefined,
): AppAddress | undefined {
  if (disposition !== "accepted") return undefined;
  return reviewAddresses(addresses, change, { draft: false, version }).previews[0];
}
