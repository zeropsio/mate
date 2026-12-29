/**
 * A vault change's restarts, run by HQ (`service_restarts`, Karel 12-21 #1579 R5): the tab starts
 * them before it writes the values (`start-vault-restarts`) and marks the values written
 * (`mark-restarts-written`), or that Zerops refused them (`mark-restarts-unwritten`: HQ ends them
 * `not_written` at once, never restarting for a value that is not there); HQ restarts the services that read them one at a time on the
 * person's token and tells the asking Mate how they ended, with or without the tab. HQ answers each
 * at once; a start or a mark sent again with its id is answered again.
 *
 * @module data/operations/hqVaultRestarts
 */
import type { HqOperation, HqVaultRestartsStart } from "../../zerops/hq/client.ts";
import type { OperationIntent, OperationReceipt } from "../model.ts";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "start-vault-restarts": {
      readonly orgId: string;
      readonly projectId: string;
      readonly start: HqVaultRestartsStart;
      /** This tab waits for their end, and lets the start go once it knows it. */
      readonly followed?: true;
    };
    readonly "mark-restarts-written": {
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
    };
    readonly "mark-restarts-unwritten": {
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
    };
  }
  interface OperationResults {
    /** The restarts as the mark found them: ended already where HQ saw no write in time. */
    readonly "mark-restarts-written": { readonly operation: HqOperation | undefined };
  }
}

/** HQ's answer is the write's end. */
const answered = (_read: unknown, _intent: unknown, receipt: OperationReceipt) =>
  receipt.outcome.kind === "succeeded";

const startVaultRestarts: OperationKind<"start-vault-restarts"> = {
  kind: "start-vault-restarts",
  executor: "hq",
  replayByRequestId: true,
  reflected: answered,
};

const markRestartsWritten: OperationKind<"mark-restarts-written"> = {
  kind: "mark-restarts-written",
  executor: "hq",
  replayByRequestId: true,
  reflected: answered,
};

const markRestartsUnwritten: OperationKind<"mark-restarts-unwritten"> = {
  kind: "mark-restarts-unwritten",
  executor: "hq",
  replayByRequestId: true,
  reflected: answered,
};

export const HQ_VAULT_RESTARTS_KINDS = [
  startVaultRestarts,
  markRestartsWritten,
  markRestartsUnwritten,
] as const;

export type HqVaultRestartsIntent = Extract<
  OperationIntent,
  { readonly kind: (typeof HQ_VAULT_RESTARTS_KINDS)[number]["kind"] }
>;
