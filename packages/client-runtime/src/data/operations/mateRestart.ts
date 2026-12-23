/**
 * Restarting a Mate's container, at Zerops: one restart, whose process is the operation's handle:
 * its row in the process family reflects it, and its terminal status ends it. The platform refuses
 * to restart a service that has failed (`serviceStackIsFailed`, measured on three Mates after a
 * platform outage, 2026-10-01), so a failed Mate is brought back by HQ instead (`restartWay`
 * `"hq"`: the account's `start-mate-restart`), which stops it and starts it on the person's token.
 *
 * @module data/operations/mateRestart
 */
import { platformWord } from "../../zerops/platformStatus.ts";
import { platformTone, type ServiceStatus } from "../../zerops/platformStatus.ts";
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
 * How a Mate's container in the status the listing reads for it is brought back: restarted at
 * Zerops, or — failed — by HQ's restart.
 */
export function restartWay(status: ServiceStatus | undefined): "restart" | "hq" {
  return status !== undefined && platformTone(status) === "failed" ? "hq" : "restart";
}

/**
 * The one intent that brings a Mate's container back, in the way its status asks for
 * (`restartWay`): every restart of a Mate, whichever screen offers it, submits this one. `id` is
 * the press's own, which HQ keeps.
 */
export function mateRestartIntent(input: {
  readonly orgId: string;
  readonly projectId: string;
  readonly serviceId: string;
  readonly status: ServiceStatus | undefined;
  readonly id: string;
}): OperationIntent {
  const { orgId, projectId, serviceId, status, id } = input;
  return restartWay(status) === "hq"
    ? { kind: "start-mate-restart", orgId, projectId, id }
    : { kind: "mate-restart", orgId, projectId, serviceId };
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
