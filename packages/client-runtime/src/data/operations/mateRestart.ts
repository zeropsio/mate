/**
 * Restarting a Mate's container, at Zerops: one restart, whose process is the operation's handle:
 * its row in the process family reflects it, and its terminal status ends it. The platform refuses
 * to restart a service that has failed (`serviceStackIsFailed`, measured on three Mates after a
 * platform outage, 2026-10-01). A Mate HQ holds is restarted by HQ (the account's
 * `start-mate-restart`), which every window sees and which stops and starts a failed one; here only
 * while HQ is away.
 *
 * @module data/operations/mateRestart
 */
import { platformWord } from "../../zerops/platformStatus.ts";
import type { OperationIntent } from "../model.ts";
import type { OperationKind } from "./kind.ts";
import {
  effectsByProcess,
  historyHolding,
  reflectedByProcess,
  settledByProcess,
} from "./processEnd.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "mate-restart": {
      /** The organization whose link observes the project's processes. */
      readonly orgId: string;
      readonly projectId: string;
      readonly serviceId: string;
      /** The tool restart this deliberate retry follows; ties its receipt to that card. */
      readonly sourceProcessId?: string;
    };
  }
}

/**
 * The one intent that restarts a Mate, whichever screen offers it: HQ's restart, under the press's
 * own `id`, or Zerops' own where HQ cannot carry it (`mateRestartsAtZerops`).
 */
export function mateRestartIntent(input: {
  readonly orgId: string;
  readonly projectId: string;
  readonly serviceId: string;
  readonly atZerops: boolean;
  readonly id: string;
}): OperationIntent {
  const { orgId, projectId, serviceId, atZerops, id } = input;
  return atZerops
    ? { kind: "mate-restart", orgId, projectId, serviceId }
    : { kind: "start-mate-restart", orgId, projectId, id };
}

export const mateRestart: OperationKind<"mate-restart"> = {
  kind: "mate-restart",
  executor: "zerops",
  reflected: (read, _intent, receipt) => reflectedByProcess(read, receipt),
  settledBy: (read, _intent, receipt) =>
    settledByProcess(
      read,
      receipt,
      (process) => `The restart ended ${platformWord(process.status)}.`,
    ),
  followsProcess: true,
  // Its process is in its project's history: held until it ends, an end met while away is read.
  observedIn: (intent, receipt) => historyHolding(intent.projectId, receipt),
  // After a lost answer: the restart's process for this very service, running or created since
  // the press.
  effectHandles: effectsByProcess,
};
