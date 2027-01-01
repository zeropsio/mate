/**
 * What an operation kind declares about itself: its intent (added to `OperationIntents`), which
 * owner executes it, and when the scope it changes shows it — so the coordinator and the progress
 * projection never name a kind. `operations/kinds.ts` lists them.
 *
 * @module data/operations/kind
 */
import type {
  Authority,
  OperationIntent,
  OperationIntents,
  OperationReceipt,
  OperationResult,
  OperationResults,
  Unobservable,
} from "../model.ts";
import type { DetailDemand } from "../demand.ts";
import type { ProjectionReads } from "../store.ts";

import type { ChangeLink } from "@t3tools/shared/hqChanges";
import type { ChangePressIntent } from "./flowWrites.ts";
import type { SavedProjectPress } from "./projectPress.ts";
import type { SavedTaskPress } from "./hqTaskSources.ts";

export type SavedChangePress = {
  readonly requestId: string;
  readonly orgId: string;
  readonly sentAt: number;
  readonly kind: ChangePressIntent["kind"];
  readonly link: ChangeLink;
  /** A Send back that carried the person's own words, which are never kept. */
  readonly withNote?: true;
};
/** A release's or a roll back's press, which holds the application's Production. */
export type SavedReleasePress = {
  readonly requestId: string;
  readonly orgId: string;
  readonly sentAt: number;
  readonly kind: "release" | "roll-back";
  readonly appId: string;
  readonly tag: string;
};
/** A press this browser keeps until HQ's answer to it is read: ids and marks, never the person's words. */
export type SavedPress = SavedChangePress | SavedReleasePress | SavedTaskPress | SavedProjectPress;

/** A refusal as HQ keeps it under a press's request id. */
export interface KeptRefusal {
  readonly code: string;
  readonly reason?: string | undefined;
}

export type IntentOf<Kind extends keyof OperationIntents & string> = Extract<
  OperationIntent,
  { readonly kind: Kind }
>;

export interface OperationKind<Kind extends keyof OperationIntents & string> {
  readonly kind: Kind;
  readonly executor: Authority;
  /**
   * The owner admits this exact request again by request id or as a PUT of the same value; a
   * function says of which intents.
   */
  readonly replayByRequestId?: true | ((intent: IntentOf<Kind>) => boolean);
  keptPress?(intent: IntentOf<Kind>, requestId: string, sentAt: number): SavedPress | undefined;
  /** HQ's kept refusal of such a press in this kind's own words; `undefined`: the general ones. */
  pressRefusal?(press: SavedPress, answer: KeptRefusal): string | undefined;
  /** The owner's settlement leaves out what the press made: sent again under its id, it says it. */
  readonly answerByReplay?: true;
  /**
   * Whether the scope the intent changes shows it now — read with the owner's receipt, whose
   * handles (a Zerops process id) name what to look for: its reflection, never its outcome.
   */
  readonly reflected: (
    read: ProjectionReads,
    intent: IntentOf<Kind>,
    receipt: OperationReceipt,
  ) => boolean;
  /**
   * An owner that answers the write as done at once (HQ's change presses): the operation stays
   * accepted until its scope shows it (`reflected`), so what the person presses next is drawn from
   * the write, never from the state it answered.
   */
  readonly endsReflected?: true;
  /**
   * Where the owner's own facts say how an accepted operation ended (its process row going
   * terminal), how they say it; `null` while they do not. Read whenever those facts change, never
   * on a clock. Without it, only the owner's receipt ends the operation.
   */
  readonly settledBy?: (
    read: ProjectionReads,
    intent: IntentOf<Kind>,
    receipt: OperationReceipt,
  ) => Settlement | null;
  /**
   * The detail that holds the accepted operation's handle (its project's process history): held as
   * a standing demand until the operation settles, so an end that came while the account was away
   * is read in the detail's next baseline.
   */
  readonly observedIn?: (intent: IntentOf<Kind>, receipt: OperationReceipt) => DetailDemand | null;
  /**
   * The detail that shows the write itself, where that is not `observedIn` (a vault's own rows):
   * held beside it while the operation is open, whoever draws it. Once it shows the write before
   * the owner's facts say its end, `observedIn` is read afresh, once: that end is due, and its push
   * may come tens of seconds after it. The other way round, once the followed processes ended and
   * the write is not shown yet, this detail is read afresh, once.
   */
  readonly reflectedIn?: (intent: IntentOf<Kind>, receipt: OperationReceipt) => DetailDemand | null;
  /**
   * The processes Zerops answered the write with are read by their id until they end, while the
   * operation is open (`DetailListing.follow`): their push may come minutes late.
   */
  readonly followsProcess?: true;
  /**
   * For an owner that keeps no request ids (Zerops, a Mate): the handles in its facts that would
   * show this intent's effect (the processes running for the service). After a lost answer, the
   * coordinator adopts exactly one that was absent at the send and no other operation holds.
   * `null` means the facts cannot tell: the original baseline is unknown, or they cannot tell
   * this intent's effect from an earlier one. `since` is when the request was recorded for sending
   * (`undefined` where it was resumed): an effect that ended is told from an earlier one only by
   * it. `before` is what the same call answered at the send; absent, the call is that baseline.
   */
  readonly effectHandles?: (
    read: ProjectionReads,
    intent: IntentOf<Kind>,
    since: number | undefined,
    before?: ReadonlyArray<string>,
  ) => ReadonlyArray<string> | null;
  /**
   * Where the kind declares a result: the one an adopted effect handle stands for (the project id
   * a lost create answered), so a lost answer leaves its caller what a receipt would have.
   */
  readonly adoptedResult?: (
    handle: string,
  ) => Kind extends keyof OperationResults ? OperationResults[Kind] : never;
}

export type Settlement =
  | { readonly kind: "succeeded" }
  | { readonly kind: "failed"; readonly reason: string; readonly code?: string }
  /**
   * The owner's facts will never say how this one ended (a newer attempt took its place): open,
   * with who acts next, never credited with the newer attempt's end.
   */
  | ({ readonly kind: "unresolved" } & Unobservable);

/**
 * A kind as the registry holds it, whatever its intent: every `OperationKind` is one, so the
 * registry and its lookups type-check with no kind registered yet.
 */
export interface RegisteredOperationKind {
  readonly kind: string;
  readonly executor: Authority;
  readonly replayByRequestId?: true | ((intent: never) => boolean);
  keptPress?(intent: OperationIntent, requestId: string, sentAt: number): SavedPress | undefined;
  pressRefusal?(press: SavedPress, answer: KeptRefusal): string | undefined;
  readonly answerByReplay?: true;
  readonly endsReflected?: true;
  readonly followsProcess?: true;
  // Methods, not properties: each kind narrows the intent it is called with to its own.
  reflected(read: ProjectionReads, intent: OperationIntent, receipt: OperationReceipt): boolean;
  settledBy?(
    read: ProjectionReads,
    intent: OperationIntent,
    receipt: OperationReceipt,
  ): Settlement | null;
  effectHandles?(
    read: ProjectionReads,
    intent: OperationIntent,
    since: number | undefined,
    before?: ReadonlyArray<string>,
  ): ReadonlyArray<string> | null;
  observedIn?(intent: OperationIntent, receipt: OperationReceipt): DetailDemand | null;
  reflectedIn?(intent: OperationIntent, receipt: OperationReceipt): DetailDemand | null;
  adoptedResult?(handle: string): OperationResult;
}
