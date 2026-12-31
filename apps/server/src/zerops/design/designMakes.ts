/**
 * Pictures and videos the Mate makes on a key HQ spends, into the boxes of a design's pages: a
 * person's press (`designs.make`) and an agent's `make_media` ask HQ the same way, and HQ's `made`
 * delivery brings the file.
 *
 * What is being made is HQ's fact (`GET /api/mate/made`): the list here is only what this Mate
 * shows every canvas on the design, read again from HQ when the server starts, so a restart loses
 * nothing being made. A made file is written into the design's `assets/` under the name the ask
 * gave it (its make's own), once, so a delivery told again finds it there. Then its box takes it:
 * the asker's own canvas puts it in as their own change where it has the design open (an undo
 * takes it out like any other), else this Mate puts it in itself. Nothing stops a make once HQ
 * took it; a failure stands on its box, in words, until somebody reads it.
 */
import {
  type DesignMakeAccepted,
  type DesignMakeInput,
  type DesignMaking,
  DesignError,
  MadeFit,
  type MadeKind,
  type MadeOffer,
} from "@t3tools/contracts";
import { designAssetNamed } from "@t3tools/shared/design/format";
import { madeRefusalWords } from "@t3tools/shared/hqMade";
import type { KeyLinkDown } from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { DesignsShape } from "./Designs.ts";
import type { MadeAnswer, MadeAsk, MadeHq } from "./madeHq.ts";
import { madePrompt, madeSaid, promptTooLong } from "./madePrompt.ts";

/** HQ's `made` delivery, without its frame's type. */
export type MadeDelivery = Omit<Extract<KeyLinkDown, { readonly type: "made" }>, "type">;

/** How long a made file waits for the asker's open canvas to put it in its box itself. */
export const PLACE_WAIT = "20 seconds";
/** How long an agent's call for a picture waits for its file (HQ ends it as lost at 3 minutes). */
export const PICTURE_WAIT = "200 seconds";

/** Who asked a make: the person who pressed, by Zerops user id and name. */
export interface Asker {
  readonly id: string;
  readonly name: string;
}

/** What the ask carries back to the Mate in `place`: the box, and who pressed. */
interface Place {
  readonly screen: string;
  readonly element: string;
  readonly by: Asker | null;
  /** A wider picture's: how its box takes it. */
  readonly fit?: MadeFit;
}

interface Entry {
  readonly path: string;
  readonly making: DesignMaking;
  readonly asker: string | null;
}

/** What an agent's make ended in: the file in the design, or why not, in words. */
export type AgentMade =
  | { readonly _tag: "made"; readonly file: string; readonly costUsd: number | undefined }
  | { readonly _tag: "failed"; readonly words: string };

export interface DesignMakesShape {
  readonly offer: (kind: MadeKind, askedBy: string | null) => Effect.Effect<MadeOffer, DesignError>;
  readonly make: (
    input: DesignMakeInput,
    asker: Asker | null,
  ) => Effect.Effect<DesignMakeAccepted, DesignError>;
  /**
   * An agent's make into the design `path` as `name` (`assets/<words>-<id>`), no box: answered at
   * HQ's acceptance, then `made` once its delivery came and stands in the copy `conversation`
   * draws in (an agent waiting on a picture). `path` and `from` as the agent wrote them: any way
   * of naming the design (`madeInto`) and its picture (`designAssetNamed`).
   */
  readonly agentMake: (input: {
    readonly path: string;
    readonly conversation?: string | undefined;
    readonly kind: MadeKind;
    readonly act: string;
    readonly model: string;
    readonly words: string;
    readonly ratio: string;
    readonly seconds?: number | undefined;
    readonly price?: number | undefined;
    readonly from?: string | undefined;
    readonly name: string;
    readonly askedBy: string | null;
  }) => Effect.Effect<
    { readonly accepted: DesignMakeAccepted; readonly made: Effect.Effect<AgentMade> },
    DesignError
  >;
  /** What the Mate makes into a design's boxes now; `watcher`: the person whose canvas asks. */
  readonly making: (
    path: string,
    watcher: string | null,
  ) => Stream.Stream<ReadonlyArray<DesignMaking>>;
  /** A failure read: it leaves the list. */
  readonly read: (path: string, id: string) => Effect.Effect<void>;
  /** The asker's canvas put the file in its box as their own change: the Mate leaves it. */
  readonly placed: (path: string, id: string) => Effect.Effect<void>;
  /** HQ's `made` delivery; true once it may be acknowledged, false to be told again. */
  readonly delivered: (made: MadeDelivery) => Effect.Effect<boolean>;
  /** Reads HQ's list of what is being made: the server's start. False while HQ does not answer. */
  readonly restore: Effect.Effect<boolean>;
}

const refused = (words: string) => new DesignError({ failure: "not_now", message: words });
const HQ_SILENT = "HQ is not answering now. Nothing was asked.";
/** HQ fell silent on the ask and on its list: it may hold the make, so it is not asked again. */
const NOT_KNOWN = new DesignError({
  failure: "unconfirmed",
  message:
    "HQ did not answer, so it is not known whether it was asked. If it was, it shows on its box.",
});
/** How many ends of agents' makes are kept for a wait that has not come yet. */
const EARLY_ENDS = 32;

/**
 * A file's name from what its make is called (`madeSaid`): `assets/a-fern-on-a-windowsill-1a2b3c4d`.
 * The id's eight letters are the file's alone: a person reads it without them (`wordsOfPicture`),
 * which knows them by a letter among them, so eight digits (one id in forty) end in an `f`.
 */
export const madeName = (said: string, kind: MadeKind, id: string): string => {
  const short = id.slice(0, 8);
  const tail = /[a-f]/u.test(short) ? short : `${short.slice(0, 7)}f`;
  const slug = said
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .split("-")
    .slice(0, 6)
    .join("-");
  return `assets/${slug === "" ? kind : slug}-${tail}`;
};

const PlaceJson = Schema.fromJsonString(
  Schema.Struct({
    screen: Schema.String,
    element: Schema.String,
    by: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
    fit: Schema.optionalKey(MadeFit),
  }),
);
const encodePlace = Schema.encodeSync(PlaceJson);
const decodePlace = Schema.decodeUnknownOption(PlaceJson);

const placeOf = (raw: string | undefined): Place | null =>
  raw === undefined ? null : Option.getOrNull(decodePlace(raw));

export const makeDesignMakes = Effect.fn("designMakes.make")(function* (options: {
  readonly hq: MadeHq;
  readonly designs: Pick<
    DesignsShape,
    "madeTarget" | "madeInto" | "madeToCopy" | "assetBytes" | "putMade" | "placeMade"
  >;
  /** This Mate as its agent's makes name it. */
  readonly mate: Effect.Effect<{ readonly name: string; readonly face?: string }>;
  /** A short id for a make's file before HQ names the make. */
  readonly newId: Effect.Effect<string>;
}) {
  const { hq, designs } = options;
  const entries = yield* SubscriptionRef.make<ReadonlyMap<string, Entry>>(new Map());
  /** Who has the design's makes open now, by design and person, how many times. */
  const watchers = yield* Ref.make<ReadonlyMap<string, number>>(new Map());
  const claims = new Map<string, Deferred.Deferred<void>>();
  const agentWaits = new Map<string, Deferred.Deferred<AgentMade>>();
  /** An agent's make that ended before its call waited on it (a fast refusal over the link). */
  const earlyEnds = new Map<string, AgentMade>();
  /** The deliveries being taken now, and those taken already: each is taken once. */
  const taking = new Set<string>();
  const taken = new Set<string>();

  const watchKey = (path: string, person: string) => `${path}\u0000${person}`;
  const setEntry = (id: string, entry: Entry | null) =>
    SubscriptionRef.update(entries, (now) => {
      const next = new Map(now);
      if (entry === null) next.delete(id);
      else next.set(id, entry);
      return next;
    });

  const answerOr = <A>(answer: MadeAnswer<A>, kind: MadeKind): Effect.Effect<A, DesignError> =>
    answer._tag === "answered"
      ? Effect.succeed(answer.value)
      : Effect.fail(
          refused(answer._tag === "silent" ? HQ_SILENT : madeRefusalWords(answer.refusal, kind)),
        );

  /** A picture of the design's uploaded for the make to start from: its id at HQ. */
  const inputOf = (path: string, from: string | undefined, kind: MadeKind) =>
    from === undefined
      ? Effect.succeed<ReadonlyArray<string>>([])
      : Effect.gen(function* () {
          const { bytes, mimeType } = yield* designs.assetBytes(path, from);
          return [yield* answerOr(yield* hq.upload(bytes, mimeType), kind)];
        });

  /**
   * A make asked of HQ, its act's instruction before the person's words (`madePrompt`): one longer
   * than HQ takes is refused here, in our words, before HQ is asked. Its answer lost, HQ's list says whether it took it, by the make's own
   * file name; that silent too, it is not known, and nothing is asked again.
   */
  const askOnce = (ask: MadeAsk) =>
    Effect.gen(function* () {
      const tooLong = promptTooLong(ask.kind, ask.act, ask.words);
      if (tooLong !== null) return yield* Effect.fail(refused(tooLong));
      const answer = yield* hq.ask({ ...ask, words: madePrompt(ask.kind, ask.act, ask.words) });
      if (answer._tag !== "silent") return yield* answerOr(answer, ask.kind);
      const listed = yield* hq.list;
      if (listed._tag !== "answered") return yield* Effect.fail(NOT_KNOWN);
      const found = listed.value.find(({ file }) => file === ask.file);
      return found === undefined
        ? yield* Effect.fail(refused(HQ_SILENT))
        : { id: found.id, price: found.price };
    });

  const offer = (kind: MadeKind, askedBy: string | null) =>
    Effect.flatMap(hq.offer(kind, askedBy), (answer) => answerOr(answer, kind));

  const make = Effect.fn("designMakes.make")(function* (
    input: DesignMakeInput,
    asker: Asker | null,
  ) {
    const target = yield* designs.madeTarget(input.path, input.screen, input.element);
    // A picture's own acts start from the picture the box holds; a video from it, where it has one.
    const from =
      input.from ?? (target.kind !== "box" && target.file !== null ? target.file : undefined);
    if (input.act !== "new" && input.act !== "video" && from === undefined)
      return yield* refused("This box holds no picture to start from.");
    const inputs = yield* inputOf(input.path, input.act === "new" ? undefined : from, input.kind);
    const name = madeName(madeSaid(input.act, input.words, from), input.kind, yield* options.newId);
    const place: Place = {
      screen: input.screen,
      element: input.element,
      by: asker,
      ...(input.fit === undefined ? {} : { fit: input.fit }),
    };
    const accepted = yield* askOnce({
      kind: input.kind,
      act: input.act,
      model: input.model,
      words: input.words,
      inputs,
      ratio: input.ratio,
      seconds: input.seconds,
      price: input.price,
      design: input.path,
      file: name,
      place: encodePlace(place),
      askedBy: asker?.id ?? null,
    });
    const since = yield* Clock.currentTimeMillis;
    // A delivery that came first already holds it: the press keeps HQ's state.
    const already = (yield* SubscriptionRef.get(entries)).has(accepted.id);
    if (!already)
      yield* setEntry(accepted.id, {
        path: input.path,
        asker: asker?.id ?? null,
        making: {
          id: accepted.id,
          screen: input.screen,
          element: input.element,
          kind: input.kind,
          by:
            asker === null
              ? { kind: "mate", ...(yield* options.mate) }
              : { kind: "person", id: asker.id, name: asker.name },
          since,
          ...(input.fit === undefined ? {} : { fit: input.fit }),
        },
      });
    return accepted;
  });

  const agentMake: DesignMakesShape["agentMake"] = (input) =>
    Effect.gen(function* () {
      // Nothing is paid for a design that is not here to take the file.
      const path = yield* designs.madeInto(input.path);
      const from = input.from === undefined ? undefined : designAssetNamed(input.from);
      const inputs = yield* inputOf(path, from, input.kind);
      const wait = yield* Deferred.make<AgentMade>();
      const accepted = yield* askOnce({
        kind: input.kind,
        act: input.act,
        model: input.model,
        words: input.words,
        inputs,
        ratio: input.ratio,
        seconds: input.seconds,
        price: input.price,
        design: path,
        file: input.name,
        askedBy: input.askedBy,
      });
      const early = earlyEnds.get(accepted.id);
      if (early !== undefined) {
        earlyEnds.delete(accepted.id);
        yield* Deferred.succeed(wait, early);
      } else agentWaits.set(accepted.id, wait);
      const { conversation } = input;
      return {
        accepted,
        made: Deferred.await(wait).pipe(
          Effect.ensuring(Effect.sync(() => agentWaits.delete(accepted.id))),
          // Made: in the copy its agent draws in too, before its call answers.
          Effect.tap((end) =>
            end._tag === "made" && conversation !== undefined
              ? designs.madeToCopy(conversation, path)
              : Effect.void,
          ),
        ),
      };
    });

  const making = (path: string, watcher: string | null) =>
    Stream.unwrap(
      Effect.gen(function* () {
        if (watcher !== null)
          yield* Effect.acquireRelease(
            Ref.update(watchers, (now) =>
              new Map(now).set(
                watchKey(path, watcher),
                (now.get(watchKey(path, watcher)) ?? 0) + 1,
              ),
            ),
            () =>
              Ref.update(watchers, (now) => {
                const next = new Map(now);
                const left = (now.get(watchKey(path, watcher)) ?? 1) - 1;
                if (left <= 0) next.delete(watchKey(path, watcher));
                else next.set(watchKey(path, watcher), left);
                return next;
              }),
          );
        return SubscriptionRef.changes(entries).pipe(
          Stream.map((now) =>
            [...now.values()].filter((entry) => entry.path === path).map(({ making }) => making),
          ),
          Stream.changesWith(
            (a, b) => a.length === b.length && a.every((one, at) => one === b[at]),
          ),
        );
      }),
    ).pipe(Stream.scoped);

  const forget = (path: string, id: string, onlyFailed: boolean) =>
    SubscriptionRef.update(entries, (now) => {
      const entry = now.get(id);
      if (entry === undefined || entry.path !== path) return now;
      if (onlyFailed && entry.making.failed === undefined) return now;
      const next = new Map(now);
      next.delete(id);
      return next;
    });

  const placed = (path: string, id: string) =>
    Effect.gen(function* () {
      const claim = claims.get(id);
      if (claim !== undefined) yield* Deferred.succeed(claim, undefined);
      yield* forget(path, id, false);
    });

  /** The entry a delivery is of: held here, else made from what HQ handed back. */
  const entryOf = (made: MadeDelivery) =>
    Effect.gen(function* () {
      const held = (yield* SubscriptionRef.get(entries)).get(made.id);
      if (held !== undefined) return held;
      const place = placeOf(made.place);
      if (place === null) return null;
      return {
        path: made.design,
        asker: place.by?.id ?? null,
        making: {
          id: made.id,
          screen: place.screen,
          element: place.element,
          kind: made.kind,
          by:
            place.by === null
              ? { kind: "mate" as const, ...(yield* options.mate) }
              : { kind: "person" as const, id: place.by.id, name: place.by.name },
          since: yield* Clock.currentTimeMillis,
          ...(place.fit === undefined ? {} : { fit: place.fit }),
        },
      } satisfies Entry;
    });

  const failOn = (entry: Entry | null, id: string, words: string) =>
    entry === null
      ? Effect.void
      : setEntry(id, { ...entry, making: { ...entry.making, failed: words } });

  /** An agent's make's end: to its waiting call, or kept a while for the call about to wait. */
  const endAgent = (id: string, end: AgentMade) =>
    Effect.suspend(() => {
      const wait = agentWaits.get(id);
      if (wait !== undefined) return Effect.asVoid(Deferred.succeed(wait, end));
      earlyEnds.set(id, end);
      for (const old of earlyEnds.keys()) {
        if (earlyEnds.size <= EARLY_ENDS) break;
        earlyEnds.delete(old);
      }
      return Effect.void;
    });

  const delivered = (made: MadeDelivery): Effect.Effect<boolean> =>
    Effect.suspend(() => {
      // Taken already: told again, it is acknowledged and nothing is put in again (an undo stands).
      if (taken.has(made.id)) return Effect.succeed(true);
      // Being taken by an earlier telling: that one acknowledges it.
      if (taking.has(made.id)) return Effect.succeed(false);
      taking.add(made.id);
      return takeDelivery(made).pipe(
        Effect.tap((took) => Effect.sync(() => (took ? taken.add(made.id) : undefined))),
        Effect.ensuring(Effect.sync(() => taking.delete(made.id))),
      );
    });

  const takeDelivery = (made: MadeDelivery): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const entry = yield* entryOf(made);
      const agentMade = entry === null;
      if (made.state === "failed") {
        const words = madeRefusalWords({ reason: made.why ?? "" }, made.kind);
        if (agentMade) yield* endAgent(made.id, { _tag: "failed", words });
        yield* failOn(entry, made.id, words);
        return true;
      }
      const got = yield* hq.file(made.id);
      // HQ silent: told again on the next link, the file still there.
      if (got._tag === "silent") return false;
      if (got._tag === "refused") {
        const words = madeRefusalWords(got.refusal, made.kind);
        if (agentMade) yield* endAgent(made.id, { _tag: "failed", words });
        yield* failOn(entry, made.id, words);
        return true;
      }
      const put = yield* Effect.result(
        designs.putMade(
          made.design,
          made.file,
          got.value.bytes,
          entry?.making.by.kind === "person"
            ? { kind: "person", id: entry.making.by.id, name: entry.making.by.name }
            : null,
        ),
      );
      if (put._tag === "Failure") {
        const words = put.failure.message;
        if (agentMade) yield* endAgent(made.id, { _tag: "failed", words });
        yield* failOn(entry, made.id, words);
        // A design not read here yet is told again; one refused for good is acknowledged.
        return put.failure.failure !== "not_now";
      }
      const file = put.success;
      if (entry === null) {
        yield* endAgent(made.id, { _tag: "made", file, costUsd: made.costUsd });
        return true;
      }
      yield* setEntry(made.id, { ...entry, making: { ...entry.making, file } });
      const open =
        entry.asker !== null &&
        ((yield* Ref.get(watchers)).get(watchKey(entry.path, entry.asker)) ?? 0) > 0;
      if (open) {
        const claim = yield* Deferred.make<void>();
        claims.set(made.id, claim);
        const claimed = yield* Deferred.await(claim).pipe(
          Effect.timeoutOption(PLACE_WAIT),
          Effect.ensuring(Effect.sync(() => claims.delete(made.id))),
        );
        if (Option.isSome(claimed)) return true;
      }
      const placedHere = yield* Effect.result(
        designs.placeMade({
          path: entry.path,
          screen: entry.making.screen,
          element: entry.making.element,
          file,
          kind: made.kind,
          ...(entry.making.fit === undefined ? {} : { fit: entry.making.fit }),
        }),
      );
      if (placedHere._tag === "Failure" && placedHere.failure.failure === "not_now") return false;
      // Placed, or its box gone: the file stays in the design's assets either way.
      yield* setEntry(made.id, null);
      return true;
    }).pipe(Effect.catchCause(() => Effect.succeed(false)));

  const restore = Effect.gen(function* () {
    const listed = yield* hq.list;
    if (listed._tag !== "answered") return false;
    for (const one of listed.value) {
      const place = placeOf(one.place);
      if (place === null || (yield* SubscriptionRef.get(entries)).has(one.id)) continue;
      const since = Date.parse(one.askedAt);
      yield* setEntry(one.id, {
        path: one.design,
        asker: place.by?.id ?? null,
        making: {
          id: one.id,
          screen: place.screen,
          element: place.element,
          kind: one.kind,
          by:
            place.by === null
              ? { kind: "mate", ...(yield* options.mate) }
              : { kind: "person", id: place.by.id, name: place.by.name },
          since: Number.isFinite(since) ? since : yield* Clock.currentTimeMillis,
          ...(place.fit === undefined ? {} : { fit: place.fit }),
        },
      });
    }
    return true;
  });

  return {
    offer,
    make,
    agentMake,
    making,
    read: (path, id) => forget(path, id, true),
    placed,
    delivered,
    restore,
  } satisfies DesignMakesShape;
});
