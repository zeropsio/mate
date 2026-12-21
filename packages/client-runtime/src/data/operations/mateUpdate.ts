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
       * Under the release loader: the components the person confirmed, with the version each was
       * offered at. The request asks for these alone (`zerops.mate.update`'s `targets`).
       */
      readonly targets?: MateUpdateTargets | undefined;
    };
  }
}
/** The components an Update under the release loader asks for, each with its offered version. */
export interface MateUpdateTargets {
  readonly mate?: string | undefined;
  readonly zcp?: string | undefined;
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
}
/** `unconfirmed`: the Mate is back but its reading cannot say yet, for a bounded wait to end. */
type UpdateVerdict = Settlement | "unconfirmed" | null;

/**
 * The loader's one shape of a wait on a busy Mate in `waiting.mate` (mate-loader `waitBusy`):
 * `busy: ` and the first blocker the Mate's drain named, which leads with its conversation's id
 * and `: ` where that conversation's run or its question to the person holds the update.
 */
const BUSY_ON_CONVERSATION = /^busy: ([\w-]{8,}): (active run|accepted run|open request)$/u;

/**
 * What holds the Mate's update back, as its release loader records it: the conversation whose run
 * or question the update waits on, so that run can be stopped, in the Mate's own words for it
 * (`updateHeldWhy`). None while the loader waits on anything else.
 */
export interface UpdateHeld {
  readonly words: string;
  readonly conversationId: string;
}

export function updateHeld(
  update: ExecutionEnvironmentUpdate | null | undefined,
): UpdateHeld | undefined {
  const waits = update?.loader?.waiting["mate"];
  const named = waits === undefined ? null : BUSY_ON_CONVERSATION.exec(waits);
  if (named === null) return undefined;
  return {
    words:
      named[2] === "open request" ? "a question waits for an answer" : "a turn hasn't finished",
    conversationId: named[1]!,
  };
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
  /** The `lastAsk` of the reading that first listed the receipt. */
  readonly acceptedAsk?: string | undefined;
  /**
   * Whether the reading just seen is current: one older than the newest seen (a stale container
   * reading replayed by an unrelated store publication) proves nothing missing.
   */
  readonly current: boolean;
}
/** Whether ask `a` came after ask `b`; an absent ask is before every ask. */
const askAfter = (a: string | undefined, b: string | undefined) =>
  a !== undefined && (b === undefined || Date.parse(a) > Date.parse(b));
export function watchLoader(
  prior: LoaderWatch | undefined,
  requestId: string,
  loader: NonNullable<ExecutionEnvironmentUpdate["loader"]>,
): LoaderWatch {
  const listed = loader.requests.some((each) => each.id === requestId);
  if (prior === undefined)
    return {
      lastAsk: loader.lastAsk,
      asks: 0,
      accepted: listed,
      ...(listed ? { acceptedAsk: loader.lastAsk } : {}),
      current: true,
    };
  // The asks only move forward: a reading behind the newest seen counts no run and is not current.
  const behind = askAfter(prior.lastAsk, loader.lastAsk);
  const moved = askAfter(loader.lastAsk, prior.lastAsk);
  const accepted = prior.accepted || listed;
  return {
    lastAsk: behind ? prior.lastAsk : loader.lastAsk,
    asks: prior.asks + (moved ? 1 : 0),
    accepted,
    ...(prior.accepted
      ? { acceptedAsk: prior.acceptedAsk }
      : listed
        ? { acceptedAsk: loader.lastAsk }
        : {}),
    current: !behind,
  };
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
    // A receipt is gone only from a reading of a run after the one that listed it: an older
    // reading, or one of the same ask, may predate the press.
    if (watch?.current === false) return null;
    if (watch?.accepted === true && askAfter(watch.lastAsk, watch.acceptedAsk))
      return { kind: "failed", reason: "The update's receipt is gone from this Mate's loader." };
    if (watch !== undefined && watch.asks >= 2)
      return { kind: "failed", reason: "This Mate's loader ran without taking the update." };
    return null;
  }
  if (!request.done) return null;
  const parts = Object.entries(request.outcome);
  const failed = parts.filter(([, outcome]) => outcome.state === "failed");
  // A failed part names the version it was going to (`resolved`), not the one it stayed on.
  if (failed.length > 0)
    return {
      kind: "failed",
      reason: `The update of ${listWords(
        failed.map(([component, outcome]) =>
          componentWords(component, request.resolved[component] ?? outcome.version),
        ),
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
 * How a press ended, as far as the server's facts say: under the release loader by its request's
 * receipt, else by the version the Mate answers on; the boot that answered (or, with the answer lost, the boot at the press) is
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
