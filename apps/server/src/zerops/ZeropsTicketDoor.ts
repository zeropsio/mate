/**
 * ZeropsTicketDoor — what HQ says of a ticket a browser presents. The Mate holds no ticket and no
 * list of people: it redeems each presented ticket at HQ's Mate door under its own project key
 * (mate-hq `spec/protocol.md`, "Mate link", Ticket redeem) and admits on that answer alone. A
 * ticket never becomes a session.
 *
 * HQ takes a ticket once, so the Mate asks once per presented ticket, and once more only under the
 * key it holds by then when HQ refused the key it asked with. HQ's `200`
 * admits and its `409 conflict/ticket_refused` refuses; anything else (no key, no answer within
 * the wait, another status, a body this build cannot read) decides nothing, so nobody is admitted
 * on that ticket and the browser asks a new one. Only a ticket's form is asked about, and only so
 * many asks wait on HQ at once: one beyond them is left unanswered without asking.
 *
 * Before a ticket costs one of those asks, the Mate checks HQ's signature on it with the keys
 * HQ publishes (`GET /api/mate/ticket-keys`, read at the start and after each link's welcome,
 * kept on disk): a forged ticket is refused unasked, so strangers' first frames hold no slot
 * (Jan's re-audit L-2; `ticketSignature.ts`). A ticket naming a key the Mate does not hold reads
 * HQ's keys once more (one read between two welcomes, shared by every such ticket), then is
 * refused if the key is still unknown: a new key reaches the Mate with HQ's deploy, whose relink
 * welcomes it, and a ticket signed before that welcome still opens.
 *
 * Whether HQ answers this Mate at all is the door's to say too (`hqSilent`), by an ask of its own
 * that no browser can influence: `GET /api/mate/state` with no parts, one read of HQ's records.
 *
 * The same keys prove a key HQ hands a new Mate (`hqKeyHttp.ts`). That Mate has had no welcome and
 * may hold no key of its own, so HQ's keys are asked for without one, and a proof naming a key the
 * Mate does not hold reads them again, at most once per {@link PROOF_KEYS_READ_EVERY_MS}.
 *
 * @module ZeropsTicketDoor
 */
import type { ZeropsUserId } from "@t3tools/contracts";
import {
  type MateProjectRole,
  type MateTicketRole,
  PresentedTicket,
  TicketRedeemed,
} from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../config.ts";
import {
  keyProofVerdict,
  NO_TICKET_KEYS,
  type TicketKeys,
  ticketVerdict,
} from "./ticketSignature.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

/** Who HQ lets into the conversation, and the role on the Mate's project HQ read for them. */
export type TicketAdmission =
  | { readonly entry: "operates"; readonly role: MateTicketRole }
  | { readonly entry: "watches"; readonly role: MateProjectRole };

/** What HQ answered the redeem of one presented ticket. */
export type RedeemedTicket =
  | {
      readonly kind: "admitted";
      readonly userId: ZeropsUserId;
      readonly sessionId: string;
      /** The admission HQ read for the person. */
      readonly admission: TicketAdmission;
      /** How long a connection opened or extended with the ticket may stay open, from `askedAtMs`. */
      readonly grantSeconds: number;
      /** How long the person's HQ session still lasts, from `askedAtMs`; an older HQ does not say. */
      readonly sessionSeconds: number | undefined;
      /** When the Mate asked HQ (`monotonicMs`), before HQ counted the grant: a grant never outlasts HQ's own. */
      readonly askedAtMs: number;
    }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered" };

export class ZeropsTicketDoor extends Context.Service<
  ZeropsTicketDoor,
  {
    /** Asks HQ once for the admission of `ticket`; one that has not a ticket's form is refused unasked. */
    readonly redeem: (ticket: string) => Effect.Effect<RedeemedTicket>;
    /**
     * Asks HQ now, under the Mate's key, and says what the Mate hears of it since. A Mate with no key
     * to ask with hears no silence.
     */
    readonly listen: Effect.Effect<"answers" | "unsure" | "silent">;
    /** Whether HQ is silent: two asks of `listen` in a row got no answer, and nothing else did since. */
    readonly silent: Effect.Effect<boolean>;
    /** HQ answered the Mate elsewhere (its link's welcome). */
    readonly answered: Effect.Effect<void>;
    /** Reads HQ's ticket keys again, beside the caller (the link's welcome): never waits on HQ. */
    readonly refreshKeys: Effect.Effect<Fiber.Fiber<void>>;
    /** Whether HQ signed the hand-over of `key` to this Mate and its proof has not expired. */
    readonly proofHolds: (handOver: {
      readonly key: string;
      readonly proof: string;
    }) => Effect.Effect<boolean>;
  }
>()("t3/zerops/ZeropsTicketDoor") {}

/** How long one redeem waits on HQ. */
export const REDEEM_WAIT = Duration.seconds(10);
/** How long one ask of `listen` waits: HQ may ask Zerops about the Mate's key twice, 10 s each. */
const LISTEN_WAIT = Duration.seconds(25);
/** Unanswered asks in a row that make a silence: one may meet an HQ process that is going away. */
const UNHEARD_IS_SILENCE = 2;
/** The longest an HQ session lasts, whatever an answer says. */
const SESSION_SECONDS_MAX = 6 * 60 * 60;
/** Milliseconds on a clock no correction of the wall clock moves: what a grant is counted on. */
export const monotonicMs = Effect.map(Clock.monotonicTimeNanos, (nanos) =>
  Number(nanos / 1_000_000n),
);
/** The least time between two reads of HQ's keys that hand-overs' proofs cause. */
const PROOF_KEYS_READ_EVERY_MS = 5_000;
/** How many redeems wait on HQ at once: a Mate's people reconnecting together, never a stranger's flood. */
const REDEEMS_UNANSWERED_MAX = 64;

const hasTicketForm = Schema.is(PresentedTicket);
const decodeFirstFrame = Schema.decodeUnknownOption(Schema.Struct({ ticket: PresentedTicket }), {
  onExcessProperty: "error",
});
/** The ticket a socket's first frame presents; none where the frame is anything but a ticket. */
export const presentedTicket = (firstFrame: unknown): Option.Option<string> =>
  Option.map(decodeFirstFrame(firstFrame), ({ ticket }) => ticket);

const decodeRedeemed = Schema.decodeUnknownOption(TicketRedeemed);
const TicketKeysAnswer = Schema.Struct({
  keys: Schema.Array(
    Schema.Struct({
      kid: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
      publicKey: Schema.String,
    }),
  ),
  refuseUnsigned: Schema.Boolean,
});
const decodeKeys = Schema.decodeUnknownOption(TicketKeysAnswer);
const decodeKeysFile = Schema.decodeUnknownOption(Schema.fromJsonString(TicketKeysAnswer));
const encodeKeysFile = Schema.encodeEffect(Schema.fromJsonString(TicketKeysAnswer));
/** The file the last keys HQ answered are kept in, under the Mate's state directory. */
const TICKET_KEYS_FILE = "zerops-ticket-keys.json";
const decodeRefusal = Schema.decodeUnknownOption(
  Schema.Struct({ code: Schema.Literal("conflict"), reason: Schema.Literal("ticket_refused") }),
);

const StateAnswer = Schema.Struct({ mate: Schema.Unknown });
const Refusal = Schema.Struct({ code: Schema.String });
const isStateAnswer = Schema.is(StateAnswer);
const isRefusal = Schema.is(Refusal);
/**
 * Whether `status` and `body` are HQ's answer to a Mate's read. Any failure under HQ's own `code` is
 * one, Zerops' silence included; a page of the balancer before HQ is none.
 */
export const isHqAnswer = (status: number, body: unknown): boolean =>
  status === 200 ? isStateAnswer(body) : isRefusal(body);

type Asked =
  | { readonly kind: "admitted"; readonly answer: TicketRedeemed }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered"; readonly why: string };

const admissionOf = (answer: TicketRedeemed): TicketAdmission =>
  answer.entry === "operates"
    ? { entry: "operates", role: answer.role }
    : { entry: "watches", role: answer.role };

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  /** The redeems HQ has not answered yet. */
  let unanswered = 0;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const keysFile = path.join(config.stateDir, TICKET_KEYS_FILE);
  /** HQ's ticket keys as last answered, kept across restarts; none until HQ names one. */
  let held: TicketKeys = yield* Effect.gen(function* () {
    if (!(yield* fileSystem.exists(keysFile))) return NO_TICKET_KEYS;
    const kept = decodeKeysFile(yield* fileSystem.readFileString(keysFile));
    if (Option.isNone(kept))
      yield* Effect.logWarning("zerops ticket door: kept ticket keys unreadable");
    return Option.getOrElse(kept, () => NO_TICKET_KEYS);
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("zerops ticket door: kept ticket keys could not be read", cause).pipe(
        Effect.as(NO_TICKET_KEYS),
      ),
    ),
  );
  let writes = 0;
  const keep = (keys: TicketKeys) =>
    Effect.gen(function* () {
      held = keys;
      const written = `${keysFile}.${(writes += 1)}.tmp`;
      const text = yield* encodeKeysFile(keys);
      yield* fileSystem.writeFileString(written, text);
      yield* fileSystem.rename(written, keysFile);
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("zerops ticket door: the ticket keys could not be kept", cause),
      ),
    );
  /** HQ's `200` replaces the keys, its `404` leaves none; anything else keeps them. */
  const fetchKeys = Effect.gen(function* () {
    const environment = config.zerops;
    if (environment === undefined) return;
    const ask = (key: string | undefined) =>
      httpClient.execute(
        HttpClientRequest.get(`${environment.hqOrigin}/api/mate/ticket-keys`).pipe(
          HttpClientRequest.setHeaders({
            ...(key === undefined ? {} : { authorization: `Project ${key}` }),
            accept: "application/json",
          }),
        ),
      );
    const response = (yield* requestWithMateKey(mateKey, ask)).response ?? (yield* ask(undefined));
    if (response.status === 404) return yield* keep(NO_TICKET_KEYS);
    if (response.status !== 200) {
      yield* Effect.logWarning("zerops ticket door: HQ did not give its ticket keys", {
        status: response.status,
      });
      return;
    }
    const answer = decodeKeys(yield* response.json);
    if (Option.isNone(answer)) {
      yield* Effect.logWarning("zerops ticket door: HQ's ticket keys are unreadable");
      return;
    }
    yield* keep(answer.value);
    yield* Effect.logInfo("zerops ticket door: HQ's ticket keys", {
      keys: answer.value.keys.length,
      refuseUnsigned: answer.value.refuseUnsigned,
    });
  }).pipe(
    Effect.timeoutOrElse({ duration: REDEEM_WAIT, orElse: () => Effect.void }),
    Effect.catchCause((cause) =>
      Effect.logWarning("zerops ticket door: HQ's ticket keys could not be read", cause),
    ),
  );
  const keysScope = yield* Effect.scope;
  let lastRead: { readonly fiber: Fiber.Fiber<void>; readonly atMs: number } | undefined;
  const readKeys = Effect.gen(function* () {
    const fiber = yield* Effect.forkIn(fetchKeys, keysScope);
    lastRead = { fiber, atMs: yield* Clock.currentTimeMillis };
    return fiber;
  });
  /** The one read of HQ's keys an unknown `kid` may cause since the last welcome. */
  let unknownKeyRead: Fiber.Fiber<void> | undefined;
  const refreshKeys = Effect.suspend(() => {
    unknownKeyRead = undefined;
    return readKeys;
  });
  yield* refreshKeys;
  const readKeysForUnknown = Effect.suspend(() => {
    if (unknownKeyRead !== undefined) return Fiber.join(unknownKeyRead);
    return Effect.flatMap(readKeys, (fiber) => {
      unknownKeyRead = fiber;
      return Fiber.join(fiber);
    });
  });
  const verdict = (ticket: string) =>
    Effect.gen(function* () {
      const projectId = config.zerops?.projectId;
      const first = ticketVerdict(ticket, { projectId, held });
      if (first !== "unknownKey") return first;
      yield* readKeysForUnknown;
      const again = ticketVerdict(ticket, { projectId, held });
      return again === "unknownKey" ? "refuse" : again;
    });

  const proofHolds: ZeropsTicketDoor["Service"]["proofHolds"] = (handOver) =>
    Effect.gen(function* () {
      const verdictNow = Effect.map(Clock.currentTimeMillis, (nowMs) =>
        keyProofVerdict(handOver, { projectId: config.zerops?.projectId, held, nowMs }),
      );
      const first = yield* verdictNow;
      if (first !== "unknownKey") return first === "holds";
      const now = yield* Clock.currentTimeMillis;
      const recent =
        lastRead !== undefined && now - lastRead.atMs < PROOF_KEYS_READ_EVERY_MS
          ? lastRead.fiber
          : yield* readKeys;
      yield* Fiber.join(recent);
      return (yield* verdictNow) === "holds";
    });

  /** The asks of `listen` HQ left unanswered since it last answered anything. */
  let unheard = 0;
  let answeredAtMs = -Infinity;
  const answered = Effect.map(monotonicMs, (now) => {
    unheard = 0;
    answeredAtMs = now;
  });

  const askHq = (ticket: string): Effect.Effect<Asked> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined)
        return { kind: "unanswered", why: "not a Zerops project" } as const;
      return yield* requestWithMateKey(mateKey, (key) =>
        httpClient.execute(
          HttpClientRequest.post(`${environment.hqOrigin}/api/mate/ticket/redeem`).pipe(
            HttpClientRequest.setHeaders({
              authorization: `Project ${key}`,
              accept: "application/json",
            }),
            HttpClientRequest.bodyJsonUnsafe({ ticket }),
          ),
        ),
      ).pipe(
        Effect.flatMap(({ response }): Effect.Effect<Asked, unknown> =>
          response === undefined
            ? Effect.succeed({ kind: "unanswered", why: "no Mate key" })
            : response.status !== 200 && response.status !== 409
              ? response.json.pipe(
                  Effect.match({ onFailure: () => false, onSuccess: isRefusal }),
                  Effect.tap((hqsOwn) => (hqsOwn ? answered : Effect.void)),
                  Effect.as<Asked>({ kind: "unanswered", why: `status ${response.status}` }),
                )
              : response.json.pipe(
                  Effect.tap((body) =>
                    response.status === 200 || isRefusal(body) ? answered : Effect.void,
                  ),
                  Effect.map((body): Asked => {
                    if (response.status === 409)
                      return Option.isSome(decodeRefusal(body))
                        ? { kind: "refused" }
                        : { kind: "unanswered", why: "another conflict" };
                    return Option.match(decodeRedeemed(body), {
                      onNone: (): Asked => ({ kind: "unanswered", why: "unreadable answer" }),
                      onSome: (answer): Asked => ({ kind: "admitted", answer }),
                    });
                  }),
                ),
        ),
        Effect.match({
          onFailure: (): Asked => ({ kind: "unanswered", why: "unreachable" }),
          onSuccess: (asked) => asked,
        }),
        Effect.timeoutOrElse({
          duration: REDEEM_WAIT,
          orElse: () => Effect.succeed<Asked>({ kind: "unanswered", why: "timed out" }),
        }),
      );
    });

  const listen: ZeropsTicketDoor["Service"]["listen"] = Effect.gen(function* () {
    const environment = config.zerops;
    if (environment === undefined) return "answers";
    const beganMs = yield* monotonicMs;
    const unheardBecause = yield* requestWithMateKey(mateKey, (key) =>
      httpClient.execute(
        HttpClientRequest.get(`${environment.hqOrigin}/api/mate/state?parts=`).pipe(
          HttpClientRequest.setHeaders({
            authorization: `Project ${key}`,
            accept: "application/json",
          }),
        ),
      ),
    ).pipe(
      Effect.flatMap(({ response }) =>
        response === undefined
          ? Effect.succeed(null)
          : response.json.pipe(
              Effect.match({
                onFailure: () => `status ${response.status}, unreadable`,
                onSuccess: (body) =>
                  isHqAnswer(response.status, body) ? null : `status ${response.status}`,
              }),
            ),
      ),
      Effect.match({ onFailure: () => "unreachable", onSuccess: (why) => why }),
      Effect.timeoutOrElse({ duration: LISTEN_WAIT, orElse: () => Effect.succeed("timed out") }),
    );
    if (unheardBecause === null) {
      if (unheard >= UNHEARD_IS_SILENCE)
        yield* Effect.logInfo("zerops ticket door: HQ answers again");
      yield* answered;
      return "answers";
    }
    // HQ answered something else since this ask began: the later answer holds.
    if (answeredAtMs >= beganMs) return "answers";
    unheard += 1;
    if (unheard <= UNHEARD_IS_SILENCE)
      yield* Effect.logWarning("zerops ticket door: HQ gave no answer", {
        why: unheardBecause,
        silent: unheard === UNHEARD_IS_SILENCE,
      });
    return unheard >= UNHEARD_IS_SILENCE ? "silent" : "unsure";
  });

  const redeem: ZeropsTicketDoor["Service"]["redeem"] = (ticket) =>
    Effect.gen(function* () {
      if (!hasTicketForm(ticket)) return { kind: "refused" } as const;
      if ((yield* verdict(ticket)) === "refuse") {
        yield* Effect.logInfo("zerops ticket door: a ticket HQ did not sign refused unasked");
        return { kind: "refused" } as const;
      }
      if (unanswered >= REDEEMS_UNANSWERED_MAX) {
        yield* Effect.logWarning("zerops ticket door: too many redeems wait on HQ", { unanswered });
        return { kind: "unanswered" } as const;
      }
      unanswered += 1;
      const askedAtMs = yield* monotonicMs;
      const asked = yield* askHq(ticket).pipe(
        Effect.ensuring(Effect.sync(() => (unanswered -= 1))),
      );
      const durationMs = (yield* monotonicMs) - askedAtMs;
      if (asked.kind === "unanswered") {
        yield* Effect.logWarning("zerops ticket door: HQ did not answer a redeem", {
          why: asked.why,
          durationMs,
        });
        return { kind: "unanswered" } as const;
      }
      yield* Effect.logInfo("zerops ticket door: HQ answered a redeem", {
        answer: asked.kind,
        durationMs,
      });
      if (asked.kind === "refused") return { kind: "refused" } as const;
      return {
        kind: "admitted",
        userId: asked.answer.userId,
        sessionId: asked.answer.sessionId,
        admission: admissionOf(asked.answer),
        grantSeconds: asked.answer.grantSeconds,
        sessionSeconds:
          asked.answer.sessionSeconds === undefined
            ? undefined
            : Math.min(asked.answer.sessionSeconds, SESSION_SECONDS_MAX),
        askedAtMs,
      } as const;
    });

  return ZeropsTicketDoor.of({
    redeem,
    listen,
    silent: Effect.sync(() => unheard >= UNHEARD_IS_SILENCE),
    answered,
    refreshKeys,
    proofHolds,
  });
});
export const layer = Layer.effect(ZeropsTicketDoor, make);
