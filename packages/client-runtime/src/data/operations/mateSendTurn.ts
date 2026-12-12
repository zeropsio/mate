import { engineFactId } from "../families/mateEngine.ts";
import type { OperationKind } from "./kind.ts";

export interface SentAsk {
  readonly messageId: string;
  readonly threadId: string;
  readonly text: string;
  readonly at: string;
}
declare module "../model.ts" {
  interface OperationIntents {
    readonly "mate-send-turn": SentAsk & { readonly environmentId: string };
  }
  interface OperationResults {
    /** The conversation's head the engine took it at. */
    readonly "mate-send-turn": { readonly seq: number };
  }
}
/**
 * Said once its conversation's row reaches the head the engine took it at: from then on the row
 * itself says it, and what came after it.
 */
export const mateSendTurn: OperationKind<"mate-send-turn"> = {
  kind: "mate-send-turn",
  executor: "mate",
  reflected: (read, intent, receipt) => {
    const result =
      receipt.acceptance.kind === "accepted"
        ? (receipt.acceptance.result as { readonly seq?: number } | undefined)
        : undefined;
    if (result?.seq === undefined) return false;
    const row = read.fact("mateEngineRow", engineFactId(intent.environmentId, intent.threadId));
    return row.kind === "known" && row.value.revision.seq >= result.seq;
  },
};
