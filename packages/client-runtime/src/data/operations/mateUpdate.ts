import { listWords } from "@t3tools/shared/listWords";
import type { EnvironmentId, ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import { descriptorUpdateValueOf } from "../../zerops/environments/descriptor.ts";
import type { OperationKind, Settlement } from "./kind.ts";
import type { ProjectionReads } from "../store.ts";
import type { OperationReceipt, OperationResults } from "../model.ts";
import { mateOfEnvironment } from "../projections/mateLinks.ts";

declare module "../model.ts" {
  interface OperationResults {
    readonly "mate-update": {
      readonly alreadyCurrent: boolean;
      readonly version: string | null;
      /** The boot that answered. */
      readonly bootId?: string | undefined;
    };
  }
  interface OperationIntents {
    readonly "mate-update": {
      readonly environmentId: EnvironmentId;
      readonly from: string;
      readonly bootId?: string | undefined;
      readonly to: string;
      /** When it was pressed, by this client's clock: a refusal of the Mate's after it ends it. */
      readonly pressedAt?: number | undefined;
      /**
       * Only a container restart gets the Mate current: what it installs, zcp's version and the
       * mate's when that moves too. Its next boot reading them is the proof.
       */
      readonly restart?: MateRestartTarget | undefined;
    };
  }
}
export interface MateRestartTarget {
  readonly zcp?: string | undefined;
  readonly mate?: string | undefined;
}
/** What the press's answer said: absent when the answer was lost. */
interface MateUpdateAnswer {
  /** The boot that answered: a reboot is judged against it. */
  readonly bootId?: string | undefined;
}
export interface UpdateServer {
  readonly serverVersion: string;
  readonly bootId?: string | undefined;
  readonly update?: ExecutionEnvironmentUpdate | null | undefined;
}
interface Pressed {
  readonly from: string;
  readonly bootId?: string | undefined;
  readonly pressedAt?: number | undefined;
  /** What the press's own check said a restart would install. */
  readonly restart?: MateRestartTarget | undefined;
}
/** `unconfirmed`: the Mate is back but its reading cannot say yet, for a bounded wait to end. */
type UpdateVerdict = Settlement | "unconfirmed" | null;

/**
 * What holds the Mate's update back, while zcp keeps it postponed: the Mate's own words from the
 * drain it refused, and the conversation whose run it waited on when they lead with its id and
 * `: ` (the Mate's `updateHeldWhy`), so that run can be stopped. Since: when it last refused.
 */
export interface UpdateHeld {
  readonly words: string;
  readonly since: string;
  readonly conversationId?: string;
}

export function updateHeld(update: ExecutionEnvironmentUpdate | null | undefined) {
  const automatic = update?.automatic;
  const why = automatic?.postponedWhy;
  if (automatic?.phase !== "postponed" || why === undefined || why === "") return undefined;
  const named = /^([\w-]{8,}): (.+)$/u.exec(why);
  return {
    words: named?.[2] ?? why,
    since: automatic.postponedSince ?? "",
    ...(named === null ? {} : { conversationId: named[1]! }),
  } satisfies UpdateHeld;
}

/** zcp writes `v9.226.0`; the press named `9.226.0`. */
const zcpVersionText = (version: string) => version.replace(/^v(?=\d)/u, "");

/**
 * One part of what a restart installs, as the next boot's reading says it — never a version
 * comparison here (MU-1): on the version pressed for, or current where the reading knows the
 * latest; behind where it knows, else unknown.
 */
function reached(
  target: string | undefined,
  installed: string | undefined,
  current: boolean | undefined,
  latest: string | undefined,
): "yes" | "no" | "unknown" {
  if (target === undefined || installed === target) return "yes";
  if (latest === undefined || latest === "" || current === undefined) return "unknown";
  return current ? "yes" : "no";
}

/** A restart press: the next boot's reading of what it installs. */
function restartVerdict(
  target: MateRestartTarget,
  pressed: Pressed,
  server: UpdateServer,
  answer: MateUpdateAnswer | undefined,
): UpdateVerdict {
  const update = server.update ?? undefined;
  const baseline = answer?.bootId ?? pressed.bootId;
  if (baseline === undefined || server.bootId === undefined || server.bootId === baseline)
    return null;
  const zcp = update?.zcp;
  const parts = [
    {
      words: `Zerops Control Plane ${target.zcp}`,
      state: reached(
        target.zcp,
        zcp === undefined ? undefined : zcpVersionText(zcp.installed),
        zcp === undefined ? undefined : !zcp.behind,
        zcp?.latest,
      ),
    },
    {
      words: `mate ${target.mate}`,
      state: reached(
        target.mate,
        server.serverVersion,
        update === undefined ? undefined : !update.available,
        update?.latest,
      ),
    },
  ];
  const missed = parts.filter((part) => part.state === "no").map((part) => part.words);
  if (missed.length > 0)
    return { kind: "failed", reason: `The restart didn't install ${listWords(missed)}.` };
  return parts.some((part) => part.state === "unknown") ? "unconfirmed" : { kind: "succeeded" };
}

/**
 * How a press ended, as far as the server's facts say: a press whose check read that only a
 * restart gets the Mate current is judged by what the next boot reads, any other by the version
 * the Mate answers on; the boot that answered (or, with the answer lost, the boot at the press) is
 * the baseline a reboot is judged against.
 */
export function updateVerdict(
  pressed: Pressed,
  server: UpdateServer | null,
  answer?: MateUpdateAnswer,
): UpdateVerdict {
  if (server === null) return null;
  // The Mate refused the drain this press asked for: it says what its work held it on.
  const held = updateHeld(server.update);
  if (
    held !== undefined &&
    pressed.pressedAt !== undefined &&
    Date.parse(held.since) >= pressed.pressedAt
  )
    return { kind: "failed", reason: held.words };
  if (pressed.restart !== undefined)
    return restartVerdict(pressed.restart, pressed, server, answer);
  if (server.serverVersion !== pressed.from) return { kind: "succeeded" };
  const baseline = answer?.bootId ?? pressed.bootId;
  if (baseline === undefined || server.bootId === undefined || server.bootId === baseline)
    return null;
  return {
    kind: "failed",
    reason: `The update did not take: this Mate is still on ${pressed.from}.`,
  };
}
export function updateOutcome(
  pressed: Pressed,
  server: UpdateServer | null,
  answer?: MateUpdateAnswer,
): Settlement | null {
  const verdict = updateVerdict(pressed, server, answer);
  return verdict === "unconfirmed" ? null : verdict;
}
export function updateServer(read: ProjectionReads, environmentId: string): UpdateServer | null {
  const link = read.derived(mateOfEnvironment, environmentId);
  const reading = link?.container.reading?.reading;
  if (link?.watched !== true || reading?.kind !== "ready") return null;
  return { ...reading.descriptor, update: descriptorUpdateValueOf(reading.descriptor.update) };
}
/** What the press's answer said, read off its receipt; absent when it was lost. */
export function updateAnswer(
  receipt: OperationReceipt | null | undefined,
): MateUpdateAnswer | undefined {
  const acceptance = receipt?.acceptance;
  if (acceptance?.kind !== "accepted") return undefined;
  const result = acceptance.result as OperationResults["mate-update"] | undefined;
  return result?.bootId === undefined ? {} : { bootId: result.bootId };
}
export const mateUpdate: OperationKind<"mate-update"> = {
  kind: "mate-update",
  executor: "mate",
  reflected: (read, intent, receipt) =>
    updateOutcome(intent, updateServer(read, intent.environmentId), updateAnswer(receipt)) !== null,
  settledBy: (read, intent, receipt) =>
    updateOutcome(intent, updateServer(read, intent.environmentId), updateAnswer(receipt)),
};
