import type { ConversationRowState } from "@t3tools/contracts";
import type { ThreadStatusKind } from "./threadStatus.ts";

/** The kind the engine's row says before a reader applies their own visit. */
export function rowKind(
  state: ConversationRowState,
): Extract<ThreadStatusKind, "approval" | "planReady" | "input" | "working" | "failed" | "idle"> {
  switch (state.kind) {
    case "waiting":
      if (state.on === "approval") return "approval";
      if (state.on === "plan") return "planReady";
      return "input";
    case "queued":
    case "working":
      return "working";
    case "failed":
      return "failed";
    case "idle":
    case "paused":
    case "unknown":
      return "idle";
  }
}
