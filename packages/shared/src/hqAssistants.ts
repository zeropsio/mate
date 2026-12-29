/**
 * Connected assistants at HQ (mate-hq `spec/assistants.md`): AI apps outside Mate (ChatGPT, Claude,
 * Grok, Claude Code, Codex, any other) a person let read their projects and ask their own Mates.
 * A connection is one person's, in one organization, for one assistant.
 *
 * - `POST /api/assistants/requests` `{request}` (`HqAssistantRequest`): what an approval page shows
 *   of the request HQ sent the person to it with; HQ keeps nothing before the person approves.
 * - `POST /api/assistants` `{request,mayAsk}` (`HqAssistantConnected`): the approval, and where the
 *   page goes next. Both refuse `400 invalid/request` (not HQ's, or over ten minutes old) and
 *   `403 forbidden/assistants_off`.
 * - `DELETE /api/assistants/:id`: its person removes it.
 * - `PUT /api/org/assistants` `{allowed}`: an Owner or Admin turns connections on or off for the
 *   organization; off ends every one of them.
 * - The navigation value `assistants` (`HqAssistants`) is the person's own picture of all of it.
 *
 * @module hqAssistants
 */
import * as Schema from "effect/Schema";

/** One app the person connected. */
export const HqAssistant = Schema.Struct({
  id: Schema.String,
  /** What the app says of itself: never proof of who made it. */
  name: Schema.String,
  /** The host its sign-in returns to, as HQ checked it. */
  returnHost: Schema.String,
  /** It may ask the person's Mates, not only look. */
  mayAsk: Schema.Boolean,
  connectedAt: Schema.String,
  /** The UTC day (`YYYY-MM-DD`) of its last call; `null` before its first. */
  usedOn: Schema.NullOr(Schema.String),
});
export type HqAssistant = typeof HqAssistant.Type;

/** The person's connected apps, newest first, and whether the organization lets members connect any. */
export const HqAssistants = Schema.Struct({
  allowed: Schema.Boolean,
  mine: Schema.Array(HqAssistant),
});
export type HqAssistants = typeof HqAssistants.Type;

/** A request as its approval page shows it. */
export const HqAssistantRequest = Schema.Struct({
  name: Schema.String,
  returnHost: Schema.String,
  /** It asks to ask the person's Mates; `false` asks only to look. */
  mayAsk: Schema.Boolean,
  /** Where a no returns the person. */
  declineUrl: Schema.String,
});
export type HqAssistantRequest = typeof HqAssistantRequest.Type;

/** An approval HQ took: where the page goes next. */
export const HqAssistantConnected = Schema.Struct({ returnUrl: Schema.String });
export type HqAssistantConnected = typeof HqAssistantConnected.Type;

/** HQ's reason beside `invalid` for a request that is not its own or is over ten minutes old. */
export const ASSISTANT_REQUEST_STALE = "request";
/** HQ's reason beside `forbidden` while the organization lets no member connect an app. */
export const ASSISTANTS_OFF = "assistants_off";
