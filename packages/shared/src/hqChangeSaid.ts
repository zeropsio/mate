import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { Says } from "./says.ts";

/** An RFC 3339 time, as a dev copy's lease acquisition is named. */
export const RunInstant = Schema.String.check(
  Schema.makeFilter((at: string) =>
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(at) &&
    !Number.isNaN(Date.parse(at))
      ? undefined
      : "Expected an RFC 3339 time",
  ),
);

const HqChangePress = Schema.Literals([
  "review",
  "accept",
  "accept-merge",
  /** Force: merges the Draft now, with no Preview build and no wait for GitHub checks. */
  "force-merge",
  "send-back",
  "not-now",
  "try-again",
  "stop",
  "rebuild",
  "rebuild-merge",
  "merge",
  "ask",
  "take-back",
  /** Not now, to whoever asked the reader to merge it. */
  "decline-ask",
  "drop",
]);
export type HqChangePress = typeof HqChangePress.Type;
// End-task modifies a Drop. It has no press or next move of its own.
const HqChangeOffer = Schema.Union([HqChangePress, Schema.Literal("end-task")]);
export type HqChangeOffer = typeof HqChangeOffer.Type;
const isChangeOffer = Schema.is(HqChangeOffer);
export const HqChangeOffers = Schema.Array(Schema.String).pipe(
  Schema.decodeTo(
    Schema.Array(HqChangeOffer),
    SchemaTransformation.transform<ReadonlyArray<HqChangeOffer>, ReadonlyArray<string>>({
      decode: (offers) => offers.filter(isChangeOffer),
      encode: (offers) => offers,
    }),
  ),
);

/** What brings a repository's GitHub connection back, by HQ's word for it: an Owner's or Admin's. */
export const GITHUB_REPAIR_MOVES = [
  "reconnect",
  "disconnect",
  "unarchive",
  "install",
  "accept-installation",
  "resume-installation",
  "check",
] as const;

const HqChangeNext = Schema.Struct({
  who: Schema.NullOr(
    Schema.Union([
      Schema.Array(Schema.String).check(Schema.isMinLength(1)),
      Schema.Literals(["mate", "mergers", "structure-writers"]),
    ]),
  ),
  move: Schema.Union([
    HqChangePress,
    Schema.Literals([
      ...GITHUB_REPAIR_MOVES,
      "describe",
      "merge-main",
      "build-preview",
      "wait-mate",
      "wait-build",
      "wait-base",
      // For the change `with` names, or a change carrying the setup it waits for, to land.
      "wait-setup",
      "wait-checks",
      "wait-review",
      "wait-github",
      "wait-merge",
      // HQ judges a setup change's latest push: it lands it on main by itself, or says why not.
      "wait-core",
    ]),
  ]),
  /** Why the move is asked, as HQ names it. */
  why: Schema.optionalKey(Schema.String),
  /** The Mate whose move it is asked a person something about it and waits for the answer. */
  waitsAnswer: Schema.optionalKey(Schema.Boolean),
});
export type HqChangeNext = typeof HqChangeNext.Type;
/** A next move whose `who` or `move` this build does not know reads as `null`, so its change stays readable. */
const UnreadChangeNext = Schema.Struct({ move: Schema.String }).pipe(
  Schema.decodeTo(
    Schema.Null,
    SchemaTransformation.transform({ decode: () => null, encode: () => ({ move: "unknown" }) }),
  ),
);

const Display = Schema.Struct({
  ...Says.fields,
  since: Schema.NullOr(RunInstant),
  seen: Schema.NullOr(RunInstant),
});

const Facts = Schema.Struct({
  side: Schema.String,
  reason: Schema.optionalKey(Schema.String),
  by: Schema.optionalKey(Schema.String),
  related: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
  repos: Schema.optionalKey(Schema.Array(Schema.String)),
  landed: Schema.optionalKey(Schema.Array(Schema.String)),
  checks: Schema.optionalKey(Schema.Array(Schema.String)),
  review: Schema.optionalKey(Schema.String),
});

const Picture = Schema.Struct({
  pulls: Schema.Literals(["none", "one", "many"]),
  deletes: Schema.Boolean,
  stage: Schema.Boolean,
  goes: Schema.Boolean,
  endTask: Schema.Boolean,
});

const Said = Schema.Struct({
  now: Display,
  facts: Facts,
  beside: Schema.optionalKey(Display),
  besideFacts: Schema.optionalKey(Facts),
  seat: Schema.NullOr(Schema.String),
  may: Schema.Array(Schema.Unknown),
  drop: Schema.optionalKey(Schema.Unknown),
}).check(
  Schema.makeFilter(
    ({ beside, besideFacts }) => (beside === undefined) === (besideFacts === undefined),
  ),
);

const MateWork = Schema.Struct({
  at: Schema.String,
  resumes: Schema.optionalKey(RunInstant),
  asks: Schema.optionalKey(Schema.String),
  seen: Schema.NullOr(RunInstant),
});

const May = Schema.Struct({
  act: Schema.String,
  basis: Schema.optionalKey(Schema.String),
  not: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.String),
});

const readMay = Schema.decodeUnknownOption(May);
const readActs = Schema.decodeSync(HqChangeOffers);
const readPicture = Schema.decodeUnknownOption(Picture);

export type ChangeOffer =
  | { readonly act: "review" }
  | { readonly act: Exclude<HqChangePress, "review">; readonly basis: string }
  | { readonly act: Exclude<HqChangePress, "review">; readonly not: string; readonly line: string };

function offer(value: unknown): ChangeOffer | undefined {
  const may = Option.getOrUndefined(readMay(value));
  if (!may) return;
  const [act] = readActs([may.act]);
  if (!act || act === "end-task") return;
  const { basis, not, line } = may;
  if (act === "review") {
    return basis === undefined && not === undefined && line === undefined ? { act } : undefined;
  }
  if (basis?.trim() && not === undefined && line === undefined) return { act, basis };
  if (basis === undefined && not?.trim() && line?.trim()) return { act, not, line };
  return;
}

function changeSaid(raw: typeof Said.Type) {
  const { drop, seat, may, ...reading } = raw;
  const picture = Option.getOrUndefined(readPicture(drop));
  const offers: ChangeOffer[] = [];
  for (const entry of may) {
    const item = offer(entry);
    if (!item || (item.act === "drop" && "basis" in item && !picture)) continue;
    offers.push(item);
  }
  const primary = offers.find(({ act }) => act === seat)?.act;
  return {
    ...reading,
    seat:
      primary && !["drop", "force-merge", "not-now", "decline-ask"].includes(primary)
        ? primary
        : null,
    may: offers as readonly ChangeOffer[],
    ...(picture && offers.some((item) => item.act === "drop" && "basis" in item)
      ? { drop: picture }
      : {}),
  };
}

export const ChangeFields = {
  said: Schema.optionalKey(
    Said.pipe(
      Schema.decodeTo(
        Schema.declare((value): value is ReturnType<typeof changeSaid> => Schema.is(Said)(value)),
        SchemaTransformation.transform<ReturnType<typeof changeSaid>, typeof Said.Type>({
          decode: changeSaid,
          encode: (value) => value,
        }),
      ),
    ),
  ),
  mateWork: Schema.optionalKey(MateWork),
  next: Schema.optionalKey(Schema.Union([Schema.Null, HqChangeNext, UnreadChangeNext])),
};
const Change = Schema.Struct(ChangeFields);
export type ChangeAdditions = typeof Change.Type;
export const readChangeAdditions = Schema.decodeUnknownSync(Change);

export const CheckFields = {
  check: Schema.optionalKey(
    Schema.Struct({
      says: Display,
      reason: Schema.String,
      total: Schema.NullOr(Schema.Int),
      done: Schema.NullOr(Schema.Int),
    }),
  ),
};
export const readCheckAdditions = Schema.decodeUnknownSync(Schema.Struct(CheckFields));
export type CheckAdditions = ReturnType<typeof readCheckAdditions>;

export const Decline = Schema.Unknown.pipe(
  Schema.decodeTo(
    Schema.NullOr(Schema.Struct({ act: Schema.Literal("decline-ask"), basis: Schema.String })),
    SchemaTransformation.transform({
      decode: (value) => {
        const item = offer(value);
        return item?.act === "decline-ask" && "basis" in item
          ? { act: item.act, basis: item.basis }
          : null;
      },
      encode: (value) => value,
    }),
  ),
);
export const readRefusalAdditions = Schema.decodeUnknownSync(
  Schema.Struct({ line: Schema.optionalKey(Schema.String) }),
);
