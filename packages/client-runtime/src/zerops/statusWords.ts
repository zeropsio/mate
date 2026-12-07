import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

/** Shared by presentation and Crew projections that receive an already resolved thread kind. */
export function statusLabel(kind: Exclude<ThreadStatusKind, "idle">): string;
export function statusLabel(kind: "idle"): null;
export function statusLabel(kind: ThreadStatusKind): string | null;
export function statusLabel(kind: ThreadStatusKind): string | null {
  switch (kind) {
    case "approval":
      return "Approval";
    case "input":
      return "Input";
    case "failed":
      return "Failed";
    case "connecting":
      return "Connecting";
    case "working":
      return "Working";
    case "planReady":
      return "Plan Ready";
    case "monitoring":
      return "Monitoring";
    case "done":
      return "Done";
    case "woke":
      return "Woke";
    case "idle":
      return null;
  }
}
