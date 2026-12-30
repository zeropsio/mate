import type { ConversationRowState, ConversationStands } from "@t3tools/contracts";
import type { ThreadStatusKind } from "./threadStatus.ts";

type RowKind = Extract<
  ThreadStatusKind,
  "approval" | "planReady" | "input" | "working" | "failed" | "idle"
>;

/** The kind of each word the engine says of a conversation (`apps/server` `read/stands.ts`). */
const STANDS_KIND: ReadonlyMap<string, RowKind> = new Map<string, RowKind>([
  ["approval", "approval"],
  ["question", "input"],
  ["ask", "input"],
  ["stopping", "working"],
  ["resuming", "working"],
  ["silent", "working"],
  ["working", "working"],
  ["starting", "working"],
  ["queued", "working"],
  ["taking-up", "working"],
  ["helpers", "working"],
  ["paused", "idle"],
  ["cut", "failed"],
  ["not-yours", "failed"],
  ["signed-out", "failed"],
  ["key-refused", "failed"],
  ["out-of-credit", "failed"],
  ["failed", "failed"],
  ["stopped", "idle"],
  ["waits-mate", "idle"],
  ["done", "idle"],
  ["archived", "idle"],
  ["new", "idle"],
]);

/**
 * The kind of what the engine says of a conversation (`ConversationStands`), before a reader applies
 * their own visit. Null where it says nothing, or a word this version does not know: the same
 * record's `state` is read then, never another record's.
 */
export function standsKind(stands: ConversationStands | undefined): RowKind | null {
  if (stands === undefined) return null;
  // A paused conversation trying again is at work: its turn is the Mate's.
  if (stands.says.word === "paused" && stands.turn === "mate") return "working";
  return STANDS_KIND.get(stands.says.word) ?? null;
}

/** The kind the engine's row says before a reader applies their own visit. */
export function rowKind(state: ConversationRowState): RowKind {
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
