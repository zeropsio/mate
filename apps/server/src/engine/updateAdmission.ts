import * as Effect from "effect/Effect";
import * as PubSub from "effect/PubSub";
import type { CommandResult, EffectId, Rejection } from "@t3tools/contracts";
import { makeAdmissionFence } from "../update/AdmissionFence.ts";
import type { CrewHold } from "../update/MateUpdateDrain.ts";
import { isUpdateCandidate } from "../update/UpdateCandidate.ts";

import type { CommandTag } from "./domain/command.ts";

export const UPDATE_DRAIN_MESSAGE =
  "Update ready; waiting for your work to finish. Try again after the update.";

/**
 * Only inputs that settle or stop accepted work may cross a closed admission fence: a lease's
 * binding is the record of what a running turn's agent did, and an answer heard elsewhere settles
 * a wait the conversation already holds.
 */
const allowedDuringUpdate = (tag: CommandTag): boolean => {
  switch (tag) {
    case "Stop":
    case "Withdraw":
    case "TakeBack":
    case "Answer":
    case "Dismiss":
    case "CloseSession":
    case "CancelWake":
    case "EffectSettled":
    case "ProviderSignals":
    case "Recovered":
    case "BindLease":
    case "LeaseReused":
    case "CallNamedDraft":
    case "UnbindLease":
    // A candidate's boot closes the old asks its conversations left behind, before its commit.
    case "CloseUnnamedStart":
    // The crew's start settled: a queue it held goes on.
    case "HoldForCrew":
    // A taken notice's settlement, an answer heard elsewhere, or the mark on one sent.
    case "RecordSettledNotice":
    case "ForgetMateAnswer":
    case "MarkMateAnswer":
    // HQ's word that the person put the Board ask's work: an answer heard elsewhere.
    case "BoardPutTold":
    // HQ's word that the restarts of the person's save ended: an answer heard elsewhere.
    case "VaultRestartedTold":
    // zcp's word that an asked value is there: an answer heard elsewhere.
    case "ValueHeldTold":
      return true;
    default:
      return false;
  }
};

/** Why a person's answer is refused once the update's final idle proof is under way. */
const UPDATE_SEALED_MESSAGE =
  "The Mate is updating: your question stays open; answer it once the update is done.";

/**
 * A person's answer, once the update's final idle proof is under way: a run left to the restart
 * would take it into a turn the restart then cuts, and the person would be asked again.
 */
const sealedDuringUpdate = (tag: CommandTag): boolean =>
  tag === "Answer" ||
  tag === "BoardPutTold" ||
  tag === "VaultRestartedTold" ||
  tag === "ValueHeldTold";

export const makeUpdateAdmission = makeAdmissionFence(allowedDuringUpdate, sealedDuringUpdate);

/** What the person reads when the fence refuses a command: the seal's reason, or the drain's. */
export const updateRefusal = (tag: CommandTag): string =>
  allowedDuringUpdate(tag) ? UPDATE_SEALED_MESSAGE : UPDATE_DRAIN_MESSAGE;

/**
 * The refusal of a command the engine turned away before writing a receipt, as the fence does:
 * nothing of it is kept, so its sender still owes it. None for an accepted one, and none for every
 * other refusal, which is the conversation's own kept answer.
 */
export const unkeptRefusal = (result: CommandResult): Rejection | undefined =>
  result._tag === "Rejected" && result.rejection.reason === "unknown"
    ? result.rejection
    : undefined;

export type UpdateAdmission = Effect.Success<typeof makeUpdateAdmission>;

/** What a held effect starts: a crewmate's turn, or the Mate's on a report to it. */
export type HeldKind = "turn" | "report";

/**
 * What an update holds back while it drains besides the commands its fence refuses: an effect
 * whose handler waits out an update (a crew's turn or report not yet delivered) is put back untried
 * and left, so a moment with no turn running comes while a crew works on. A held row stays a
 * pending row: it starts once the update is called off, once a row queued behind it in its lane
 * lets it go (the person's message to the same crewmate), or after the restart, which ends the
 * hold with the process.
 */
export const makeUpdateHold = Effect.gen(function* () {
  let holding: CrewHold = "none";
  const parked = new Map<EffectId, HeldKind>();
  /** Reports an update that did not land let go: their reader is told so. */
  const outlasted = new Set<EffectId>();
  /** Rows let go while the hold stands: they run, and are never held again before it ends. */
  const letGone = new Set<EffectId>();
  /** What it holds back changed: the drain's proof, which counts a held row out, reads again. */
  const changed = yield* PubSub.sliding<void>(1);
  const told = (moved: boolean) =>
    moved ? PubSub.publish(changed, void 0).pipe(Effect.as(moved)) : Effect.succeed(moved);
  return {
    changed,
    /** Holds from now on; true when it was narrowed and something it held may start. */
    hold: (what: Exclude<CrewHold, "none">) =>
      Effect.suspend(() => {
        holding = what;
        if (what === "crew") return Effect.succeed(false);
        const turns = [...parked].filter(([, kind]) => kind === "turn");
        for (const [effect] of turns) parked.delete(effect);
        return told(turns.length > 0);
      }),
    /** The update is called off: what it held may start (the caller rings the worker). */
    release: Effect.suspend(() => {
      holding = "none";
      for (const [effect, kind] of parked) if (kind === "report") outlasted.add(effect);
      const moved = parked.size > 0;
      parked.clear();
      letGone.clear();
      return told(moved);
    }),
    /** Holds the effect while an update drains or a candidate waits; false otherwise, and it runs. */
    park: (effect: EffectId, kind: HeldKind) =>
      Effect.suspend(() => {
        const holds = holding === "crew" || (holding === "reports" && kind === "report");
        const held = (holds || isUpdateCandidate()) && !letGone.has(effect);
        if (held) parked.set(effect, kind);
        return told(held);
      }),
    /** A held effect may start after all (the caller claims it): false when it was not held. */
    letGo: (effect: EffectId) =>
      Effect.suspend(() => {
        const moved = parked.delete(effect);
        if (moved) letGone.add(effect);
        return told(moved);
      }),
    /** The effects held back: none of them is in flight, and none holds the update. */
    parked: Effect.sync((): ReadonlyArray<EffectId> => [...parked.keys()]),
    /** Whether an update held this report and let it go without landing. */
    outlasted: (effect: EffectId) => outlasted.has(effect),
  };
});

export type UpdateHold = Effect.Success<typeof makeUpdateHold>;
