/**
 * Pictures and videos HQ makes for a Mate on a media key (`zeropsio/mate-hq:spec/media.md`, Makes):
 * the offer, a make's answer, the Mate's list of its makes, the `made` delivery's facts, and the
 * one place every refusal and failure is put in words, for a person's card and an agent's tool
 * alike. Nobody reads a code.
 */
import { MadeKind, MadeOffer } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { usdWords } from "./usageFormat.ts";

/** `GET /api/mate/made/offer?kind=&askedBy=`: the Mate passes it on as HQ says it. */
export const HqMadeOffer = MadeOffer;

/** `POST /api/mate/made`'s `202`. */
export const HqMadeAccepted = Schema.Struct({ id: Schema.String, price: Schema.Number });
export type HqMadeAccepted = typeof HqMadeAccepted.Type;

/** One of the Mate's makes HQ holds: asked, making, or made and not taken. */
export const HqMadeListed = Schema.Struct({
  id: Schema.String,
  kind: MadeKind,
  act: Schema.String,
  state: Schema.String,
  design: Schema.String,
  file: Schema.String,
  place: Schema.optionalKey(Schema.String),
  price: Schema.Number,
  askedAt: Schema.String,
});
export type HqMadeListed = typeof HqMadeListed.Type;

export const HqMadeList = Schema.Struct({ made: Schema.Array(HqMadeListed) });

/** HQ's refusal of a make or an offer: `{code, reason, ...}` with what the reason says beside it. */
export const HqMadeRefusal = Schema.Struct({
  code: Schema.String,
  reason: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.String),
  leftUsd: Schema.optionalKey(Schema.Number),
  price: Schema.optionalKey(Schema.Number),
  by: Schema.optionalKey(Schema.String),
});
export type HqMadeRefusal = typeof HqMadeRefusal.Type;

const THINGS: Readonly<Record<MadeKind, string>> = { picture: "picture", video: "video" };

/**
 * The words for a refusal of a make, or for why a make failed: what the person or the agent reads,
 * the one place they are said. `kind` names what was asked; a reason this build does not know is
 * said as HQ's silence would be, never as its code.
 */
export function madeRefusalWords(
  refused: HqMadeRefusal | { readonly reason: string },
  kind: MadeKind,
): string {
  const thing = THINGS[kind];
  const reason = refused.reason ?? ("code" in refused ? refused.code : "");
  const extra = "code" in refused ? refused : undefined;
  switch (reason) {
    case "no-key":
      return `No key pays for ${thing}s here yet.`;
    case "not-on":
      return `The key here does not pay for ${thing}s yet: who gave it can let it.`;
    case "over-limit":
      return extra?.limit === "person"
        ? `The share of this month for this Mate's person is spent${extra.leftUsd === undefined ? "" : `: ${usdWords(extra.leftUsd)} left`}.`
        : `The key's limit for this month is spent${extra?.leftUsd === undefined ? "" : `: ${usdWords(extra.leftUsd)} left`}.`;
    case "price-changed":
      return extra?.price === undefined
        ? "The price changed since it was shown. Nothing was charged."
        : `The price is ${usdWords(extra.price)} now. Nothing was charged.`;
    case "busy":
      return kind === "video"
        ? "A video is being made already. One more once it is in."
        : "4 pictures are being made already. One more once one is in.";
    case "refused-words":
      return `The provider refused these words. Nothing was charged.`;
    case "key-refused":
      return "The provider no longer accepts the key.";
    case "model-refused":
      return "The key may not use this model.";
    case "no-credit":
      return "The provider has no credit left on the key.";
    case "too-busy":
      return "The provider is too busy now. Try again in a minute.";
    case "provider-failed":
      return `The provider could not make the ${thing}. Nothing was charged.`;
    case "too-large":
      return `The ${thing} came larger than 20 MB, so it was not kept.`;
    case "lost":
      return `The ${thing} did not come back in time.`;
    case "interrupted":
      return `HQ restarted while the ${thing} was being made, and nothing came back; its price is counted. Make it again.`;
    case "unusable":
      return `What came back was no ${thing} a page can use. Make it again.`;
    case "key-removed":
      return `The key was removed before the ${thing} was asked for.`;
    case "made_not_found":
      return `HQ no longer holds this ${thing}.`;
    case "not_the_giver":
      return "Only who gave the key can let it pay for more.";
    case "act":
      return `This model does not make that from the picture given.`;
    case "asked_by":
      return "Who asked could not be told.";
    case "design":
    case "file":
      return "The design or the file's name is not one a make can take.";
    case "inputs":
      return "The picture to start from could not be used.";
    case "kind":
      return "Only pictures and videos are made.";
    case "place":
      return "The box to put it in could not be told.";
    case "price":
      return "A video goes with the price it was shown.";
    case "ratio":
      return "This model does not make that shape.";
    case "seconds":
      return "This model does not make a video that long.";
    case "words":
      return "Say what is in it in 1 to 4,000 characters.";
    case "model":
      return "This model is not offered now.";
    case "pays":
      return "Say what the key pays for.";
    case "month_usd":
    case "person_usd":
      return "A limit is more than $0 and at most $10,000, a person's at most the month's.";
    case "use":
      return "Only calls, pictures and videos are asked for.";
    default:
      return "HQ did not take it. Try again in a moment.";
  }
}

/** A day's makes of one payer, project, application, Mate's person, kind and model. */
const HqMadeUsageRow = Schema.Struct({
  payer: Schema.String,
  day: Schema.String,
  projectId: Schema.NullOr(Schema.String),
  appId: Schema.NullOr(Schema.String),
  appName: Schema.NullOr(Schema.String),
  mate: Schema.NullOr(Schema.String),
  chief: Schema.Boolean,
  /** `null`: an automated Mate's. */
  userId: Schema.NullOr(Schema.String),
  kind: MadeKind,
  model: Schema.String,
  made: Schema.Number,
  failed: Schema.Number,
  seconds: Schema.Number,
  usd: Schema.Number,
  /** Makes whose cost no answer gave: their price counts. */
  estimated: Schema.Number,
});
export type HqMadeUsageRow = typeof HqMadeUsageRow.Type;

/** `GET /api/made/usage?month=`: `whole`, whether it holds everybody's makes on the organisation's key. */
export const HqMadeUsage = Schema.Struct({
  whole: Schema.Boolean,
  rows: Schema.Array(HqMadeUsageRow),
});
export type HqMadeUsage = typeof HqMadeUsage.Type;
