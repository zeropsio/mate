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
});
export type HqActivityEntry = typeof HqActivityEntry.Type;

export const HqActivityPage = Schema.Struct({
  entries: Schema.Array(HqActivityEntry),
  next: Schema.NullOr(Schema.String),
});
export type HqActivityPage = typeof HqActivityPage.Type;

/** What of the activity is read: what people did, or everything. */
export type HqActivityShow = "people" | "everything";
