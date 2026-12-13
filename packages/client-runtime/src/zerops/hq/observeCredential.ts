/** Personal observe authority metadata; the credential itself never enters a client. */
import { openLiterals } from "@t3tools/shared/openLiterals";
import * as Schema from "effect/Schema";
/**
 * Why HQ ended Observe and nobody started it again, absent while it is not stopped (mate-hq
 * spec/observe.md, the observe-credential read): `owner_changed` when a hand-over or take-over
 * ended it. An open field: a word this client does not know reads as unknown.
 */
export const ObserveStopped = openLiterals(["owner_changed"]);
export type ObserveStopped = typeof ObserveStopped.Type;
export const ObserveCredential = Schema.Struct({
  authorized: Schema.Boolean,
  userId: Schema.NullOr(Schema.String),
  expiresAt: Schema.NullOr(Schema.String),
  stopped: Schema.optionalKey(ObserveStopped),
});
export type ObserveCredential = typeof ObserveCredential.Type;
