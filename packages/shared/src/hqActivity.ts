/**
 * An organization's activity, as HQ answers it (`spec/protocol.md`, Activity): who — a person, a
 * Mate, GitHub, HQ, an HQ operator or an access token — did what in the organization, newest first,
 * one page at a time. Only the organization's Owners and Admins read it.
 *
 * - `GET /api/activity?by=&before=&limit=` (`HqActivityPage`): a page of entries, with `by=people` of
 *   those a person or an access token did; `next` is the `before` that reads the page after it, `null`
 *   on the last.
 *
 * @module hqActivity
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** Who acted. */
export const HqActivityActor = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("person"), userId: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("mate"),
    mateProjectId: Schema.String,
    /** The person the Mate acted for, `null` when none was named. */
    forUserId: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("github") }),
  Schema.Struct({ kind: Schema.Literal("core") }),
  /** An HQ operator, never named. */
  Schema.Struct({ kind: Schema.Literal("operator") }),
  /** A Zerops access token that is no Mate's own. HQ does not know whose it is. */
  Schema.Struct({ kind: Schema.Literal("token") }),
]);
export type HqActivityActor = typeof HqActivityActor.Type;

export const HqActivityEntry = Schema.Struct({
  id: Schema.String,
  at: Schema.String,
  action: Schema.String,
  /**
   * `unknown`: it may have taken effect, and its result never arrived. `cancelled`: taken back before
   * it took effect. `needs_review`: it waits for a person's review.
   */
  outcome: Schema.Literals(["ok", "failed", "refused", "unknown", "cancelled", "needs_review"]),
  actor: HqActivityActor,
  appId: Schema.NullOr(Schema.String),
  repo: Schema.NullOr(Schema.String),
  number: Schema.NullOr(Schema.Number),
  subjectId: Schema.NullOr(Schema.String),
  subjectLabel: Schema.NullOr(Schema.String),
  sha: Schema.NullOr(Schema.String),
  /**
   * When the last command of an operator's `diagnostic_session` ended, `null` for any other entry.
   */
  endedAt: Schema.NullOr(Schema.String),
  /** The person it was done to: who a Mate was handed to, invited or removed. An older HQ omits it. */
  aboutUserId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /**
   * What a rename, a move or a switched default branch changed, from and to: a move's applications,
   * `null` for none. `null` for any other entry and one from before HQ kept them; an older HQ omits both.
   */
  was: Schema.optionalKey(Schema.NullOr(Schema.String)),
  now: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** What an operator said they were in a Mate for. An older HQ omits it, and each member below. */
  why: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** Which way somebody came into a Mate's computer: `ssh`, `zerops`, `code`, or one HQ cannot name. */
  way: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** When what has no `endedAt` was last seen going on. */
  seenAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** How many times a service tried to get in. */
  times: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  /** The service that tried to get in, `null` where HQ cannot name it. */
  fromService: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** Somebody did it and HQ does not know who: the actor stays `core`. */
  unknownWho: Schema.optionalKey(Schema.Boolean),
});
export type HqActivityEntry = typeof HqActivityEntry.Type;

export const HqActivityPage = Schema.Struct({
  entries: Schema.Array(HqActivityEntry),
  next: Schema.NullOr(Schema.String),
});
export type HqActivityPage = typeof HqActivityPage.Type;

export const HqMateEntryRow = Schema.Struct({
  ...HqActivityEntry.fields,
  outcome: Schema.String,
  actor: Schema.Union([HqActivityActor, Schema.Struct({ kind: Schema.Literal("unknown") })]).pipe(
    Schema.catchDecoding(() => Effect.succeedSome({ kind: "unknown" } as const)),
  ),
});
export type HqMateEntryRow = typeof HqMateEntryRow.Type;

const addedTime = Schema.NullOr(Schema.String).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(null)),
);
export const HqMateEntriesPage = Schema.Struct({
  entries: Schema.Array(HqMateEntryRow),
  next: HqActivityPage.fields.next,
  keptSince: Schema.NullOr(Schema.String),
  watchedUntil: Schema.NullOr(Schema.String),
  changesReadUntil: Schema.NullOr(Schema.String),
  ownedFrom: addedTime,
  /** `null` where nobody has watched yet; an earlier HQ does not say. */
  watchedSince: Schema.optionalKey(Schema.NullOr(Schema.String)),
  unwatchedSince: addedTime,
  changesUnreadSince: addedTime,
  nobodySince: addedTime,
  inNow: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  /** The owner's computers close when somebody comes into the Mate; absent where they don't yet. */
  doorInForce: Schema.optionalKey(Schema.Boolean),
});
export type HqMateEntriesPage = typeof HqMateEntriesPage.Type;
