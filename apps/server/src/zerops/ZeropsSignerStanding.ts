/**
 * ZeropsSignerStanding — whether a person who signed a provider login in here may still run turns
 * on it: their signer standing, as HQ answers it.
 *
 * HQ reads the standing of each person it records as a signer of this Mate (the
 * sign-ins the link reports) from Zerops' private API under HQ's own identity, never a token of the person, and
 * answers them all: `GET {hqOrigin}/api/mate/signers/standing` under the Mate's own key. Each crew turn and each
 * run that opens for a Mate's message, on a login its person signed, asks it (`ZeropsTurnAdmission`). So does a look
 * at messages before it sends any (`MessageWork`), again each minute while one waits for the answer. A run carried
 * on later and the Mate's report to HQ do not ask. Offboarding signs out whoever it hears has lost the project
 * (`ZeropsOffboarding`), from {@link ZeropsSignerStanding.heard}.
 *
 * HQ silent for a person — no key, no answer within {@link STANDING_WAIT}, anything but a `200`,
 * `unknown` for them, or no verdict for them at all (HQ has not recorded their sign-in yet) —
 * leaves the last answer heard for them deciding while it is at most {@link LAST_STANDING_HOLDS}
 * old, and cannot say past that. The last answers live in memory only: a restart forgets them and
 * the first turn after it asks HQ. Silence is never published: a read that cannot say signs
 * nobody out.
 *
 * @module ZeropsSignerStanding
 */
import type { ZeropsUserId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";
import { keepHeard, standingNow, type HeardStanding } from "./admission/heldStanding.ts";

/**
 * A person's signer standing as HQ says it: `may` run turns here now; `no_access` (an active
 * member this project does not open for); `left` (not a member of the organization any more).
 */
export type SignerStanding = "may" | "no_access" | "left";

/** One answer HQ gave: the standing of each person it spoke for, by Zerops user id. */
export type SignerStandings = Readonly<Record<string, SignerStanding>>;

/** How long one ask waits on HQ. */
const STANDING_WAIT = Duration.seconds(10);
/** How long the last answer heard for a person decides while HQ is silent. */
export const LAST_STANDING_HOLDS = Duration.minutes(15);

const SPOKEN: ReadonlySet<string> = new Set<SignerStanding>(["may", "no_access", "left"]);

/** HQ's `200` body; a verdict this server does not know (`unknown` among them) cannot say. */
const StandingAnswer = Schema.Struct({ signers: Schema.Record(Schema.String, Schema.String) });
const decodeStandingAnswer = Schema.decodeUnknownOption(StandingAnswer);

export class ZeropsSignerStanding extends Context.Service<
  ZeropsSignerStanding,
  {
    /**
     * `userId`'s signer standing: HQ asked now, or while it is silent the last answer heard for
     * them at most {@link LAST_STANDING_HOLDS} ago; `undefined` when neither can say.
     */
    readonly standing: (userId: ZeropsUserId) => Effect.Effect<SignerStanding | undefined>;
    /** A brief that resumes without another press requires a fresh answer from HQ. */
    readonly current: (userId: ZeropsUserId) => Effect.Effect<SignerStanding | undefined>;
    /** The last answer heard for `userId`, at most {@link LAST_STANDING_HOLDS} ago; HQ is not asked. */
    readonly last: (userId: ZeropsUserId) => Effect.Effect<SignerStanding | undefined>;
    /** Every answer HQ gives, as it is heard. */
    readonly heard: Stream.Stream<SignerStandings>;
  }
>()("t3/zerops/ZeropsSignerStanding") {}

type Asked =
  | { readonly kind: "answer"; readonly verdicts: Readonly<Record<string, string>> }
  | { readonly kind: "silent"; readonly why: string };

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  const last = yield* Ref.make<ReadonlyMap<string, HeardStanding>>(new Map());
  const heard = yield* PubSub.unbounded<SignerStandings>();

  /** HQ's answer now: every person's verdict as HQ worded it, or why HQ is silent. */
  const askHq = Effect.gen(function* () {
    const environment = config.zerops;
    if (environment === undefined) return { kind: "silent", why: "not a Zerops project" } as const;
    const key = yield* mateKey.read;
    if (key === undefined) return { kind: "silent", why: "no Mate key" } as const;
    return yield* httpClient
      .get(`${environment.hqOrigin}/api/mate/signers/standing`, {
        headers: { authorization: `Project ${key}`, accept: "application/json" },
      })
      .pipe(
        Effect.flatMap((response): Effect.Effect<Asked, unknown> =>
          response.status !== 200
            ? Effect.succeed({ kind: "silent", why: `status ${response.status}` })
            : response.json.pipe(
                Effect.map((body) =>
                  Option.match(decodeStandingAnswer(body), {
                    onNone: (): Asked => ({ kind: "silent", why: "unreadable answer" }),
                    onSome: (answer): Asked => ({ kind: "answer", verdicts: answer.signers }),
                  }),
                ),
              ),
        ),
        Effect.orElseSucceed((): Asked => ({ kind: "silent", why: "unreachable" })),
        Effect.timeoutOrElse({
          duration: STANDING_WAIT,
          orElse: () => Effect.succeed<Asked>({ kind: "silent", why: "timed out" }),
        }),
      );
  });

  /** Asks HQ once, keeps and publishes what it said, and answers the standings it spoke. */
  const ask = Effect.gen(function* () {
    const startedAtMs = yield* Clock.currentTimeMillis;
    const asked: Asked = yield* askHq;
    const heardAtMs = yield* Clock.currentTimeMillis;
    const durationMs = heardAtMs - startedAtMs;
    if (asked.kind === "silent") {
      yield* Effect.logWarning("zerops signer standing: HQ did not answer", {
        why: asked.why,
        durationMs,
      });
      return undefined;
    }
    const counts: Record<string, number> = {};
    const standings: Record<string, SignerStanding> = {};
    for (const [userId, verdict] of Object.entries(asked.verdicts)) {
      const spoken = SPOKEN.has(verdict) ? (verdict as SignerStanding) : undefined;
      const counted = spoken ?? "unknown";
      counts[counted] = (counts[counted] ?? 0) + 1;
      if (spoken !== undefined) standings[userId] = spoken;
    }
    yield* Effect.logInfo("zerops signer standing: HQ answered", { ...counts, durationMs });
    // Two asks at once both write: the later heard wins.
    yield* Ref.update(last, (kept) => keepHeard(kept, standings, heardAtMs));
    yield* PubSub.publish(heard, standings);
    return standings as SignerStandings;
  });

  const standingOf = (userId: ZeropsUserId, spoken: SignerStanding | undefined) =>
    Effect.gen(function* () {
      const kept = (yield* Ref.get(last)).get(userId);
      const now = yield* Clock.currentTimeMillis;
      return standingNow(spoken, kept, now, Duration.toMillis(LAST_STANDING_HOLDS));
    });

  return ZeropsSignerStanding.of({
    current: (userId) => Effect.map(ask, (said) => said?.[userId]),
    standing: (userId) => Effect.flatMap(ask, (said) => standingOf(userId, said?.[userId])),
    last: (userId) => standingOf(userId, undefined),
    heard: Stream.fromPubSub(heard),
  });
});

export const layer = Layer.effect(ZeropsSignerStanding, make);
