/**
 * Pictures and videos a Mate makes on a key HQ spends: what HQ offers the person who presses (whose
 * key pays, its models and prices, what is left this month, what is wrong), and the words each
 * state is said in. HQ decides every answer (`zeropsio/mate-hq:spec/media.md`); nothing here
 * chooses a payer, a model or a price.
 */
import { videoPrice } from "@t3tools/shared/madePrice";
import { usdWords } from "@t3tools/shared/usageFormat";
import { listSome, oneOrMany } from "@t3tools/shared/listWords";

import { OPENAI_BILLING_URL, OPENAI_KEYS_URL, type VoiceWords } from "~/zerops/voice/voice.logic";

/** The contract's literals (`KeyProvider`, `CardKind`, `MadeAct`), as a card reads them. */
export type KeyProvider = "openrouter" | "openai";
export type CardKind = "picture" | "video";
type MadeAct = "new" | "another" | "change" | "wider" | "cutout" | "video";

/**
 * A make into a box as a canvas draws it (`DesignMaking`): from the Mate taking it until its file
 * stands in the box, or a failure until read.
 */
export interface MakingBox {
  readonly id: string;
  readonly screen: string;
  readonly element: string;
  readonly kind: CardKind;
  readonly by:
    | { readonly kind: "person"; readonly id: string; readonly name: string }
    | { readonly kind: "mate"; readonly name: string; readonly face?: string };
  readonly since: number;
  readonly file?: string;
  readonly failed?: string;
  /** A wider picture's: how its box takes it (`MadeFit`, `boxFitEdits`). */
  readonly fit?: BoxFit;
}

/** How a box takes a wider picture (`MadeFit`): its ratio, and its new width where it grows. */
export interface BoxFit {
  readonly ratio: string;
  readonly width?: number;
}

export const PROVIDER_NAMES: Readonly<Record<KeyProvider, string>> = {
  openrouter: "OpenRouter",
  openai: "OpenAI",
};

/** Where a key of each provider is made, and where its credit is added. */
export const PROVIDER_PAGES: Readonly<
  Record<KeyProvider, { readonly keys: string; readonly credit: string }>
> = {
  openrouter: {
    keys: "https://openrouter.ai/settings/keys",
    credit: "https://openrouter.ai/settings/credits",
  },
  openai: { keys: OPENAI_KEYS_URL, credit: OPENAI_BILLING_URL },
};

/** Where a key of each provider is made and how its keys begin, for the field that takes one. */
export const keyMakerOf = (provider: KeyProvider) => ({
  name: PROVIDER_NAMES[provider],
  keys: PROVIDER_PAGES[provider].keys,
  begins: provider === "openrouter" ? "sk-or-" : "sk-",
});

/**
 * What a make does: a new one from words, another take of a picture, a picture changed by words,
 * the same scene wider, its subject cut out, or a video over a picture (its first frame).
 */
export type CardAct = "new" | "another" | "change" | "wider" | "cutout" | "alive";

/** A picture model HQ offers, with the acts it takes and its price as HQ guesses it. */
export interface PictureModel {
  readonly id: string;
  readonly name: string;
  readonly acts: ReadonlyArray<CardAct>;
  readonly ratios: ReadonlyArray<string>;
  /** A token-priced picture's price before it is made is a guess: said "about". */
  readonly aboutUsd: number;
}

/** A video model HQ offers, priced by the second, exactly. */
export interface VideoModel {
  readonly id: string;
  readonly name: string;
  readonly perSecondUsd: number;
  readonly seconds: ReadonlyArray<number>;
  readonly ratios: ReadonlyArray<string>;
  /** As the provider names it: `720p`. */
  /** As the provider names it, `720p`, where HQ's table says it. */
  readonly resolution?: string;
  /** Whether it comes with sound; a design's video plays muted either way. */
  readonly sound?: boolean;
}

/** What is wrong with the key that pays: it stays the one used, and says so. */
export type MadeTrouble =
  | { readonly reason: "key-refused" }
  /** The provider's own credit is spent. */
  | { readonly reason: "no-credit" }
  /** HQ's limit this month: the key's, or the person's share of the organisation's key. */
  | {
      readonly reason: "over-limit";
      readonly limit: "key" | "person";
      readonly of: number;
      /** When the month starts again, in words: `1 January`. */
      readonly again: string;
    };

/** A member's ask for pictures on the organisation's key. */
export type PicturesAsk =
  | { readonly state: "asked"; readonly at: string }
  | { readonly state: "not-now"; readonly by: string; readonly on: string };

/** Who gave a key: its `setBy`, who alone may widen what it pays for. */
export interface KeyGiver {
  readonly name: string;
  readonly me: boolean;
}

/** HQ's offer to the person who presses, on this Mate. */
export interface CardOffer {
  readonly organization: string;
  /** Who may set the organisation's key: its Owners and Admins, by name. */
  readonly admins: ReadonlyArray<string>;
  readonly admin: boolean;
  /** Whose key pays this person's makes here; null where none does, and `missing` says why. */
  readonly payer: "own" | "organization" | null;
  readonly missing?:
    | { readonly reason: "no-key" }
    /** A key is there that does not pay for this kind; its giver can let it. */
    | {
        readonly reason: "not-on";
        readonly provider: KeyProvider;
        readonly giver: KeyGiver;
        /** The key cannot pay for it at all: an OpenAI key makes no videos. */
        readonly never?: true;
      }
    /** Somebody else's Mate: only the organisation's key pays here, and there is none. */
    | { readonly reason: "not-here"; readonly mateOf: string };
  readonly provider?: KeyProvider;
  readonly pictures: { readonly models: ReadonlyArray<PictureModel> } | null;
  readonly videos: { readonly models: ReadonlyArray<VideoModel> } | null;
  /** What may still be spent this month by the limit that binds first, and that limit. */
  readonly left?: { readonly usd: number; readonly of: number };
  readonly trouble?: MadeTrouble;
  /** The person's ask for the organisation's key, where none pays. */
  readonly ask?: PicturesAsk | null;
}

export const adminNamesOf = (offer: Pick<CardOffer, "admins">): string => listSome(offer.admins);

/** Whose key it is, as a press's line says it. */
export const payerWords = (offer: CardOffer): string =>
  offer.payer === "own" ? "Your key" : `${offer.organization}’s key`;

/** A video's price, exactly: what HQ will hold the make to. */
export const videoPriceOf = (model: VideoModel, seconds: number): number =>
  videoPrice(model.perSecondUsd, seconds);

/** The kind's own word for the card's title, by act. */
export const MADE_TITLES: Readonly<Record<CardAct, string>> = {
  new: "Make a picture",
  another: "Make another like this",
  change: "Change it by words",
  wider: "Make it wider",
  cutout: "Remove background",
  alive: "Bring it to life",
};

export const madeTitle = (kind: CardKind, act: CardAct): string =>
  kind === "video" && act === "new" ? "Make a video" : MADE_TITLES[act];

/** What the words field asks for; null where the act takes none. */
export const wordsAsked = (kind: CardKind, act: CardAct): string | null =>
  kind === "video"
    ? "What happens in it?"
    : act === "new"
      ? "What’s in it?"
      : act === "change"
        ? "What changes?"
        : act === "another"
          ? "Anything different?"
          : null;

/** Whether the make can go without words. */
export const wordsOptional = (act: CardAct): boolean =>
  act === "another" || act === "wider" || act === "cutout";

/** What a provider refuses a key for, whose it is said as "your key" or "Acme’s key". */
const keyOutWords = (
  provider: KeyProvider,
  whose: string,
  reason: "key-refused" | "no-credit",
): string =>
  reason === "no-credit"
    ? `${PROVIDER_NAMES[provider]} has no credit left on ${whose}.`
    : `${PROVIDER_NAMES[provider]} no longer accepts ${whose}.`;

/** Who asks for pictures on the organization's key, as its Owners and Admins are told. */
export const picturesAskWords = (people: ReadonlyArray<string>): string =>
  `${listSome(people)} ${oneOrMany(people.length, "wants to make pictures with their Mate", "want to make pictures with their Mates")}.`;

/**
 * The press that turns down who asks for voice or pictures. HQ takes one Not now as the answer to
 * every ask for either, so while somebody asks for the other use the press names it.
 */
export const mediaNotNowWord = (
  asksFor: "voice" | "pictures",
  asked: Readonly<Record<"voice" | "pictures", ReadonlyArray<string>>>,
): string => {
  const other = asksFor === "voice" ? "pictures" : "voice";
  return asked[other].length > 0 ? `Not now to ${other} too` : "Not now";
};

/** A kept OpenRouter key in trouble, as its settings and its Owners' and Admins' Needs you say it. */
export const picturesKeyWords = (whose: string, reason: "key-refused" | "no-credit"): string =>
  `${keyOutWords("openrouter", whose, reason)} Nothing is made on it.`;

/** The trouble's one line, as the card's foot says it. */
export function madeTroubleWords(offer: CardOffer, trouble: MadeTrouble): string {
  const whose = offer.payer === "own" ? "your key" : `${offer.organization}’s key`;
  switch (trouble.reason) {
    case "key-refused":
    case "no-credit":
      return keyOutWords(offer.provider ?? "openrouter", whose, trouble.reason);
    case "over-limit":
      return offer.payer === "own"
        ? `Your ${usdWords(trouble.of)} this month is spent.`
        : trouble.limit === "person"
          ? `Your ${usdWords(trouble.of)} on ${whose} this month is spent.`
          : `${offer.organization}’s ${usdWords(trouble.of)} this month is spent.`;
  }
}

/** Where the trouble goes away by itself, and when. */
export const troubleAgain = (trouble: MadeTrouble): string | null =>
  trouble.reason === "over-limit" ? `It starts again on ${trouble.again}.` : null;

/**
 * What the card asks of the person for this kind: to make, to ask for a key, to give one, or why
 * nothing makes here. `keyOpen`: they pressed to give a key of their own, or to replace one.
 */
export type MadeStep =
  | { readonly step: "make" }
  /** No key pays: a member asks the organisation's Owners, or brings a key of their own. */
  | { readonly step: "ask" }
  /** A key to give: the organisation's (`who` asked unless it is fixed) or the person's own. */
  | { readonly step: "key"; readonly who: "everyone" | "me" | "choose"; readonly videos: boolean }
  /** A key is there that does not pay for this kind. */
  | {
      readonly step: "not-on";
      readonly provider: KeyProvider;
      readonly giver: KeyGiver;
      readonly never: boolean;
    };

export function madeStep(offer: CardOffer, kind: CardKind, keyOpen: boolean): MadeStep {
  const videos = kind === "video";
  if (offer.payer !== null && (kind === "picture" ? offer.pictures : offer.videos) !== null) {
    if (keyOpen && offer.trouble?.reason === "key-refused")
      return { step: "key", who: offer.payer === "own" ? "me" : "everyone", videos };
    return { step: "make" };
  }
  if (keyOpen) return { step: "key", who: offer.admin ? "everyone" : "me", videos };
  const missing = offer.missing ?? { reason: "no-key" as const };
  if (missing.reason === "not-on")
    return {
      step: "not-on",
      provider: missing.provider,
      giver: missing.giver,
      never: missing.never === true,
    };
  if (!offer.admin) return { step: "ask" };
  // Somebody else's Mate: only the organisation's key pays here.
  return {
    step: "key",
    who: missing.reason === "not-here" ? "everyone" : "choose",
    videos,
  };
}

/** The line a card without a key says, beside its presses. */
export function missingWords(offer: CardOffer, kind: CardKind): string {
  const things = kind === "video" ? "Videos" : "Pictures";
  const missing = offer.missing ?? { reason: "no-key" as const };
  const names = adminNamesOf(offer);
  if (missing.reason === "not-here") return `${things} here need ${offer.organization}’s key.`;
  if (missing.reason === "not-on")
    return missing.never
      ? `${offer.organization}’s key is on ${PROVIDER_NAMES[missing.provider]}, which makes no videos.`
      : missing.giver.me
        ? `${offer.organization}’s key pays for calls only.`
        : `${missing.giver.name}, who gave ${offer.organization}’s key, can let it make ${kind === "video" ? "videos" : "pictures"}.`;
  const ask = offer.ask ?? null;
  if (ask?.state === "asked") return `You asked ${names} ${ask.at}.`;
  if (ask?.state === "not-now") return `${ask.by} said not now on ${ask.on}.`;
  return `${names} can turn ${things.toLowerCase()} on for ${offer.organization}.`;
}

/** The shapes a box is asked at, the nearest to its own: a model makes these, never any other. */
const RATIOS: ReadonlyArray<readonly [string, number]> = [
  ["1:1", 1],
  ["5:4", 5 / 4],
  ["4:5", 4 / 5],
  ["4:3", 4 / 3],
  ["3:4", 3 / 4],
  ["3:2", 3 / 2],
  ["2:3", 2 / 3],
  ["16:9", 16 / 9],
  ["9:16", 9 / 16],
  ["21:9", 21 / 9],
];

export function nearestRatio(width: number, height: number): string {
  if (!(width > 0) || !(height > 0)) return "1:1";
  const own = Math.log(width / height);
  let best = RATIOS[0]!;
  for (const each of RATIOS)
    if (Math.abs(Math.log(each[1]) - own) < Math.abs(Math.log(best[1]) - own)) best = each;
  return best[0];
}

/**
 * HQ's `invalid/key_provider`: the key was pasted under the other provider. Said beside the field,
 * naming the provider the key's own beginning says it is.
 */
export const keyProviderWords = (typed: string): string =>
  typed.trim().startsWith("sk-or-")
    ? "This is an OpenRouter key: choose OpenRouter above."
    : "This is an OpenAI key: choose OpenAI above.";

/**
 * Why a make did not go, in words; `unconfirmed`: it is not known whether HQ took it, so the card
 * offers no second press until it is shown.
 */
export interface MakeRefused {
  readonly words: string;
  readonly unconfirmed: boolean;
}

/** What a card of the Mate's maker sends: through the Mate (a make) or to HQ (a key, an ask). */
export interface MakerPresses {
  readonly make: (ask: {
    readonly screen: string;
    readonly element: string;
    readonly kind: CardKind;
    readonly act: MadeAct;
    readonly model: string;
    readonly words: string;
    readonly ratio: string;
    readonly seconds?: number;
    readonly price?: number;
    readonly fit?: BoxFit;
  }) => Promise<MakeRefused | null>;
  readonly saveKey: (
    kind: CardKind,
    provider: KeyProvider,
    key: string,
    who: "everyone" | "me",
  ) => Promise<VoiceWords | null>;
  readonly ask: () => void;
  readonly takeBack: () => void;
  readonly letIt: (kind: CardKind) => void;
  readonly check: (kind: CardKind) => void;
  /** A failure read, or a made file put in its box here as the person's own change. */
  readonly done: (id: string, how: "read" | "placed") => void;
}
