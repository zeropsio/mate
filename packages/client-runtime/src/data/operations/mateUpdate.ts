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
  /** The press's request id: under the release loader its receipt settles the press. */
  readonly requestId?: string | undefined;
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

/** How a component reads in a receipt's words. */
const componentWords = (component: string, version: string | undefined) =>
  `${component === "zcp" ? "Zerops Control Plane" : component}${version === undefined ? "" : ` ${version}`}`;

/**
 * What a client saw of the loader since a press: how many times its `lastAsk` moved and whether
 * the press's receipt was ever listed. The loader moves `lastAsk` once per discovery (one HQ ask
 * per run, never per switch), so each move counted is one run. The loader lists a request (result pending) in the same
 * save that takes its inbox file, and takes the inbox at the start of a run, before it asks; runs
 * never overlap. So the second ask seen after the press comes from a run that started after the
 * press, and a receipt still missing then was never taken: the press ends failed instead of
 * waiting forever (audit F5). A receipt listed once and gone later is lost the same way.
 */
export interface LoaderWatch {
  readonly lastAsk: string | undefined;
  readonly asks: number;
  readonly accepted: boolean;
}
export function watchLoader(
  prior: LoaderWatch | undefined,
  requestId: string,
  loader: NonNullable<ExecutionEnvironmentUpdate["loader"]>,
): LoaderWatch {
  const accepted =
    prior?.accepted === true || loader.requests.some((each) => each.id === requestId);
  if (prior === undefined) return { lastAsk: loader.lastAsk, asks: 0, accepted };
  const moved = loader.lastAsk !== undefined && loader.lastAsk !== prior.lastAsk;
  return { lastAsk: loader.lastAsk, asks: prior.asks + (moved ? 1 : 0), accepted };
}

/**
 * A press under the release loader (design section 21, C2, row D3): settled only by its own
 * request's receipt, by id, once the loader marks it done; a version change never settles it, so
 * a zcp-only update ends and a two-part update whose second part failed does not read as success.
 * A part failed names each failure; a part still waiting (done, but held back) names why.
 */
export function loaderReceiptVerdict(
  requestId: string | undefined,
  loader: NonNullable<ExecutionEnvironmentUpdate["loader"]>,
  watch?: LoaderWatch,
): Settlement | null {
  const request = loader.requests.find((each) => each.id === requestId);
  if (request === undefined) {
    if (watch?.accepted === true)
      return { kind: "failed", reason: "The update's receipt is gone from this Mate's loader." };
    if (watch !== undefined && watch.asks >= 2)
      return { kind: "failed", reason: "This Mate's loader ran without taking the update." };
    return null;
  }
  if (!request.done) return null;
  const parts = Object.entries(request.outcome);
  const failed = parts.filter(([, outcome]) => outcome.state === "failed");
  if (failed.length > 0)
    return {
      kind: "failed",
      reason: `The update of ${listWords(
        failed.map(([component, outcome]) => componentWords(component, outcome.version)),
      )} failed${failed.length === 1 && failed[0]![1].why !== undefined ? `: ${failed[0]![1].why}` : "."}`,
    };
  const waiting = parts.filter(([, outcome]) => outcome.state === "waiting");
  if (waiting.length > 0)
    return {
      kind: "failed",
      reason: `Not installed yet: ${waiting
        .map(
          ([component, outcome]) =>
            `${componentWords(component, outcome.version)} waits${outcome.why === undefined ? "" : ` (${outcome.why})`}`,
        )
        .join("; ")}.`,
    };
  return { kind: "succeeded" };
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
  watch?: LoaderWatch,
): UpdateVerdict {
  if (server === null) return null;
  const loader = server.update?.loader;
  if (loader !== undefined && pressed.requestId !== undefined)
    return loaderReceiptVerdict(pressed.requestId, loader, watch);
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
    updateOutcome(
      { ...intent, requestId: receipt?.requestId },
      updateServer(read, intent.environmentId),
      updateAnswer(receipt),
    ) !== null,
  settledBy: (read, intent, receipt) =>
    updateOutcome(
      { ...intent, requestId: receipt?.requestId },
      updateServer(read, intent.environmentId),
      updateAnswer(receipt),
    ),
};
