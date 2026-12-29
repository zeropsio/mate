/**
 * Voice at HQ (mate-hq `spec/voice.md`): the keys it keeps for a person and for an organization,
 * the calls it opens and hangs up, and what they cost. No answer of HQ's ever holds a key.
 *
 * - `PUT`, `DELETE /api/voice/key` (`HqVoiceKeyRequest`) keeps or forgets the person's own key,
 *   `GET` says whether there is one (`HqVoiceOwnKey`), for their page in another organization;
 *   `/api/org/voice-key` (`HqVoiceSharedKeyRequest`) the organization's, for its Owners and Admins.
 *   `DELETE` names the key by its `setAt`, so one that comes again removes no newer key.
 * - `POST /api/voice/calls` (`HqVoiceCallRequest` → `HqVoiceCallOpened`) opens a call with the
 *   session the Mate built; `POST /api/voice/calls/:id/report` (`HqVoiceCallReport`) says it goes on
 *   and, with a trace, how it ended.
 * - The navigation value `voice` (`HqVoice`) is the person's own picture of all of it.
 * - `POST /api/mate/voice-key` (Mate-authenticated, `HqMateVoiceKey`) takes the key a Mate kept
 *   before HQ did, once.
 *
 * @module hqVoice
 */
import * as Schema from "effect/Schema";

import { type VoiceCallTrace, VoiceLanguage, VoiceLimit, VoiceRefusal } from "@t3tools/contracts";

import { openLiterals } from "./openLiterals.ts";

export interface HqVoiceKeyRequest {
  readonly key: string;
  readonly language: VoiceLanguage;
  /** `setAt` of the key its page showed, `null` for none: a newer one is not replaced. */
  readonly seen: string | null;
}
export interface HqVoiceSharedKeyRequest {
  readonly key: string;
  /** What the person who adds it speaks, where they say it beside the key. */
  readonly language?: VoiceLanguage;
  readonly seen: string | null;
}

/** Whether the person keeps a key of their own here. */
export const HqVoiceOwnKey = Schema.Struct({ own: Schema.Boolean });

/** What OpenAI last said against a key; it stands until a use of the key succeeds. */
const HqVoiceTrouble = Schema.Struct({
  reason: openLiterals(["key-refused", "model-refused", "no-credit"]),
  limit: Schema.optionalKey(VoiceLimit),
});
export type HqVoiceTrouble = typeof HqVoiceTrouble.Type;

const HqVoiceKey = Schema.Struct({
  /** The key's last characters; of the organization's key only for its Owners and Admins. */
  hint: Schema.optionalKey(Schema.String),
  /** Who added it, by user id. */
  setBy: Schema.String,
  setAt: Schema.String,
  /** The Mate that handed it over, by name. */
  movedFrom: Schema.optionalKey(Schema.String),
  trouble: Schema.optionalKey(HqVoiceTrouble),
});
export type HqVoiceKey = typeof HqVoiceKey.Type;

/** Why HQ ended a call. */
const HqVoiceCallEnd = openLiterals([
  /** The same person began a newer one with this Mate. */
  "moved",
  /** The key was removed or replaced, or the Mate is another person's now. */
  "key-removed",
  /** It lasted as long as a call may. */
  "longest",
  /** Its page left it, or never took it up. */
  "left",
  /** OpenAI never answered. */
  "failed",
]);

/** Voice as one person may know it. */
export const HqVoice = Schema.Struct({
  /** What they speak; `null` until they chose it. */
  language: Schema.NullOr(VoiceLanguage),
  /** A call of theirs once opened on the organization's key: they know whose bill it is. */
  called: Schema.Boolean,
  own: Schema.NullOr(HqVoiceKey),
  shared: Schema.NullOr(HqVoiceKey),
  /**
   * Their ask for the organization's key. Beside a `shared` key it is the news that voice is on.
   */
  ask: Schema.NullOr(
    Schema.Struct({
      at: Schema.String,
      notNow: Schema.optionalKey(Schema.Struct({ by: Schema.String, at: Schema.String })),
    }),
  ),
  /** Their calls of the last hours, each an OpenAI session. */
  calls: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      projectId: Schema.String,
      ended: Schema.NullOr(HqVoiceCallEnd),
    }),
  ),
});
export type HqVoice = typeof HqVoice.Type;

export interface HqVoiceCallRequest {
  readonly projectId: string;
  /** The browser's own offer of a connection. */
  readonly offer: string;
  /** What the Mate says the call is (`VoiceCallSession`), untouched. */
  readonly session: string;
  /** The call this one goes on with, its line lost. */
  readonly takesOver?: string;
}
export const HqVoiceCallOpened = Schema.Struct({ id: Schema.String, answer: Schema.String });
export type HqVoiceCallOpened = typeof HqVoiceCallOpened.Type;

/** A call's figures so far; each only grows. */
export interface HqVoiceCallReport {
  readonly seconds: number;
  readonly tokensIn: number;
  readonly tokensCached: number;
  readonly tokensWritten: number;
  readonly tokensOut: number;
  /** With the last one. */
  readonly trace?: VoiceCallTrace;
}

const HqVoiceUsageRow = Schema.Struct({
  payer: openLiterals(["organisation", "own"]),
  /** UTC, by the call's start: `YYYY-MM-DD`. */
  day: Schema.String,
  /** `null`: a Chief's call belongs to no project. */
  projectId: Schema.NullOr(Schema.String),
  appId: Schema.NullOr(Schema.String),
  appName: Schema.NullOr(Schema.String),
  /** `null` for a Chief of somebody else. */
  mate: Schema.NullOr(Schema.String),
  chief: Schema.Boolean,
  userId: Schema.String,
  calls: Schema.Number,
  /** Calls whose last figures never came. */
  unfinished: Schema.Number,
  seconds: Schema.Number,
  tokensIn: Schema.Number,
  tokensCached: Schema.Number,
  tokensWritten: Schema.Number,
  tokensOut: Schema.Number,
  voiceUsd: Schema.Number,
  modelUsd: Schema.Number,
});
export type HqVoiceUsageRow = typeof HqVoiceUsageRow.Type;

/** A month of calls; `whole`: it holds everybody's calls on the organization's key. */
export const HqVoiceUsage = Schema.Struct({
  whole: Schema.Boolean,
  rows: Schema.Array(HqVoiceUsageRow),
});
export type HqVoiceUsage = typeof HqVoiceUsage.Type;

/** The key a Mate kept, with the user id of who added it. */
export interface HqMateVoiceKey {
  readonly key: string;
  readonly addedBy: string;
  readonly addedAt: string;
  readonly language?: VoiceLanguage;
}

const isRefusal = Schema.is(VoiceRefusal);
const isLimit = Schema.is(VoiceLimit);

/** Why HQ refused a voice request, where it said so in words the page acts on. */
export function hqVoiceRefusal(refused: {
  readonly reason?: unknown;
  readonly limit?: unknown;
}): { readonly refusal: VoiceRefusal; readonly limit?: VoiceLimit } | undefined {
  if (!isRefusal(refused.reason)) return undefined;
  return isLimit(refused.limit)
    ? { refusal: refused.reason, limit: refused.limit }
    : { refusal: refused.reason };
}
