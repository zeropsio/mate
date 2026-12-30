/**
 * Voice at HQ (mate-hq `spec/voice.md`): the keys it keeps for a person and for an organization,
 * the calls it opens and hangs up, and what they cost. No answer of HQ's ever holds a key.
 *
 * - The key a call runs on is a media key (`hqMediaKeys`): set, changed and tried as one.
 * - `POST /api/voice/calls` (`HqVoiceCallRequest` → `HqVoiceCallOpened`) opens a call with the
 *   session the Mate built; `POST /api/voice/calls/:id/report` (`HqVoiceCallReport`) says it goes on
 *   and, with a trace, how it ended.
 * - The navigation value `voice` (`HqVoice`) is the person's own language and calls; their keys
 *   stand in `keys`.
 * - `POST /api/mate/voice-key` (Mate-authenticated, `HqMateVoiceKey`) takes the key a Mate kept
 *   before HQ did, once.
 *
 * @module hqVoice
 */
import * as Schema from "effect/Schema";

import { type VoiceCallTrace, VoiceLanguage, VoiceLimit, VoiceRefusal } from "@t3tools/contracts";

import { openLiterals } from "./openLiterals.ts";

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
