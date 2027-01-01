/**
 * What the client offers a person of HQ's verbs, beside each thing HQ's structure streams: a `can`
 * record of verb to decision, decided by the verb rule (`zeropsOffers.ts`) over the client's own
 * live read of Zerops — the person's membership and each project's override for them.
 * HQ streams no verdict; it decides each write again on the person's fresh read, and its refusal
 * wins.
 *
 * - **A verb not decided is unknown** — Zerops not read yet, the thing absent — never a guess.
 * - **A Mate's moves** (`moveTo`) are choices, not a verb: each application, or `new`, with the
 *   kinds the move rule lets it take there; HQ answers them as the move opens.
 * - **Three states a control draws** (`hqOffer`): allowed, refused with the rule's reason (its words
 *   are `hq/refusals.ts`'), and unknown. HQ away changes none of them: a write while it is away is
 *   answered at once (`hqAwayAnswer`).
 *
 * Pure.
 *
 * @module hqOffers
 */
import * as Schema from "effect/Schema";

/**
 * One verb's decision as a gate HQ streams carries it: its reason open, so a later HQ's is read. An
 * allowing gate's reason is never read.
 */
export const HqDecision = Schema.Union([
  Schema.Struct({
    allow: Schema.Literal(true),
    reason: Schema.optionalKey(Schema.String),
    code: Schema.optionalKey(Schema.String),
  }),
  /** A closed one: `reason` the sentence a person reads, `code` the closed set a client words it by. */
  Schema.Struct({
    allow: Schema.Literal(false),
    reason: Schema.String,
    code: Schema.optionalKey(Schema.String),
    /** HQ's own sentence, where `reason` is a code this build has no words for. */
    line: Schema.optionalKey(Schema.String),
  }),
]);
export type HqDecision = typeof HqDecision.Type;

/** A `can` record: each verb decided, by verb. */
export type HqOffers = Readonly<Record<string, HqDecision>>;

/**
 * Where HQ lets the reader move a Mate (`moveTo`): each application by id, and `new` — one they
 * make for it — with the kinds it may take there. A kind this build does not know is passed by.
 */
export const HqMoveTo = Schema.Record(Schema.String, Schema.Array(Schema.String));
export type HqMoveTo = typeof HqMoveTo.Type;

export const HqMoveServices = Schema.Record(
  Schema.String,
  Schema.Array(
    Schema.Struct({ hostname: Schema.String, type: Schema.String, definition: Schema.String }),
  ),
);
export type HqMoveServices = typeof HqMoveServices.Type;

export const HqMoveRefusals = Schema.Record(
  Schema.String,
  Schema.Record(Schema.String, Schema.String),
);
export type HqMoveRefusals = typeof HqMoveRefusals.Type;

/** An application's verbs as `applicationOffers` decides the ones a fixture names. */
export type HqApplicationVerb =
  | "add_mate"
  | "structure"
  | "follow_repository"
  | "add_stage"
  | "add_production"
  | "add_git_environment";

/**
 * The verb HQ admits every write to a repository's remote on: mirroring it through the GitHub app
 * or with a token, its token, its address, disconnecting it, ending a follow.
 */
export const HQ_REMOTE_WRITE_VERB = "structure" satisfies HqApplicationVerb;

/** The verb HQ admits bringing a GitHub repository's code into Mate on: whoever develops there. */
export const HQ_FOLLOW_VERB = "follow_repository" satisfies HqApplicationVerb;

/**
 * What a control draws for one verb: allowed, refused with the rule's reason, not read yet
 * (`unknown`), or unreadable — the read it is decided from failed, named by its source. Only
 * `refused` is a no.
 */
export type HqOfferState =
  /** `refused`: why the last press was not taken, where its answer came late. */
  | { readonly kind: "allowed"; readonly refused?: string }
  /** `passing`: no missing right, it is offered again once that is over. */
  | {
      readonly kind: "refused";
      readonly reason: string;
      readonly passing?: true;
      readonly line?: string;
    }
  | { readonly kind: "unknown" }
  | { readonly kind: "unreadable"; readonly source: string };

/** One decision's state: HQ's gate as it streams it, or unknown where it said none. */
export function hqDecisionState(
  decision: HqDecision | undefined,
): Exclude<HqOfferState, { readonly kind: "unreadable" }> {
  if (decision === undefined) return { kind: "unknown" };
  if (decision.allow) return { kind: "allowed" };
  const { reason, line } = decision;
  return { kind: "refused", reason, ...(line === undefined ? {} : { line }) };
}

/** One verb's state, from its `can` record as last read. */
export function hqOffer(
  can: HqOffers | undefined,
  verb: string,
): Exclude<HqOfferState, { readonly kind: "unreadable" }> {
  return hqDecisionState(can?.[verb]);
}
