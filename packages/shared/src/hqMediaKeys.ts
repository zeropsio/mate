/**
 * Media keys at HQ (mate-hq `spec/media.md`, Keys): the provider keys HQ spends itself on calls,
 * pictures and videos, a person's own and the organisation's, what each may pay for and spend a
 * month, and the asks for one. No answer of HQ's ever holds a key.
 *
 * - `PUT`, `PATCH`, `DELETE /api/media/keys/{provider}` a person's own; `/api/org/media-keys/{provider}`
 *   the organisation's, for its Owners and Admins. A change or a removal names the key by the
 *   `setAt` its page showed, a key given says it in `seen`, so neither touches a newer one.
 * - The navigation value `keys` (`HqMediaKeys`) is the person's own picture of all of it.
 *
 * @module hqMediaKeys
 */
import * as Schema from "effect/Schema";

import { MediaProvider, VoiceLimit } from "@t3tools/contracts";

import { openLiterals } from "./openLiterals.ts";

/** What a key may pay for: calls on OpenAI alone, videos on OpenRouter alone, pictures on either. */
export const MediaUse = openLiterals(["calls", "pictures", "videos"]);
export type MediaUse = typeof MediaUse.Type;

/** What the provider last said against a key; it stands until a use of the key succeeds. */
const HqMediaTrouble = Schema.Struct({
  reason: openLiterals(["key-refused", "model-refused", "no-credit"]),
  limit: Schema.optionalKey(VoiceLimit),
});
export type HqMediaTrouble = typeof HqMediaTrouble.Type;

export const HqMediaKey = Schema.Struct({
  provider: MediaProvider,
  pays: Schema.Array(MediaUse),
  /** Who gave it, by user id: only they widen what it pays for. */
  setBy: Schema.String,
  setAt: Schema.String,
  /** The key's last characters; of the organisation's key only for its Owners and Admins. */
  hint: Schema.optionalKey(Schema.String),
  /** The Mate that handed it over, by name. */
  movedFrom: Schema.optionalKey(Schema.String),
  monthUsd: Schema.optionalKey(Schema.Number),
  /** The organisation's key: each person's Mates' share of the month. */
  personUsd: Schema.optionalKey(Schema.Number),
  /** What the reader's Mates made on it this month. */
  spentUsd: Schema.optionalKey(Schema.Number),
  /** The organisation's key, for its Owners and Admins: what everybody's did. */
  wholeUsd: Schema.optionalKey(Schema.Number),
  trouble: Schema.optionalKey(HqMediaTrouble),
});
export type HqMediaKey = typeof HqMediaKey.Type;

/** The person's keys and asks in one organisation. */
export const HqMediaKeys = Schema.Struct({
  own: Schema.Array(HqMediaKey),
  shared: Schema.Array(HqMediaKey),
  asks: Schema.Array(
    Schema.Struct({
      use: Schema.Literals(["calls", "pictures"]),
      at: Schema.String,
      notNow: Schema.optionalKey(Schema.Struct({ by: Schema.String, at: Schema.String })),
    }),
  ),
});
export type HqMediaKeys = typeof HqMediaKeys.Type;

/** `GET /api/media/keys`: which own keys the person keeps here, for their page in another one. */
export const HqOwnMediaKeys = Schema.Struct({
  own: Schema.Array(Schema.Struct({ provider: MediaProvider, pays: Schema.Array(MediaUse) })),
});

export interface HqMediaKeyRequest {
  readonly key: string;
  readonly pays: ReadonlyArray<MediaUse>;
  readonly monthUsd?: number;
  readonly personUsd?: number;
  /** `setAt` of the key its page showed, `null` for none: a newer one is not replaced. */
  readonly seen: string | null;
}

export interface HqMediaKeyChange {
  readonly pays?: ReadonlyArray<MediaUse>;
  readonly monthUsd?: number;
  readonly personUsd?: number;
  readonly setAt: string;
}

/** The key of `keys` that pays for `use`: a person's own goes before the organisation's. */
export const keyPaying = (keys: ReadonlyArray<HqMediaKey>, use: MediaUse): HqMediaKey | null =>
  keys.find((key) => key.pays.includes(use)) ?? null;
