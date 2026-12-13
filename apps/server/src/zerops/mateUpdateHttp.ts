import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ServerConfig } from "../config.ts";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import { ServerCommandReadiness } from "../spi/serverCommandReadiness.ts";
import { MATE_UPDATE_DRAIN_DEADLINE, mateUpdateExitVerdict } from "./mateUpdateDrain.ts";
import {
  awaitUpdateCommitted,
  commitUpdateCandidate,
  isDarkCandidate,
  isUpdateCandidate,
  loaderAttempt,
} from "../update/UpdateCandidate.ts";
import { dropDatabaseSnapshots } from "./mateUpdateDatabase.ts";
import { writeLoaderRequest } from "./loaderState.ts";
import {
  abandonVerdict,
  answersStarting,
  cancelCommits,
  commitVerdict,
  exitVerdict,
  LOADER_PROTOCOL,
  loaderReadiness,
} from "./mateLoaderSwitch.ts";
import {
  MATE_SCHEMA_GENERATION,
  makeMateUpdateDrain,
  readMateUpdateIdleFacts,
  reopenMateUpdateAdmission,
} from "./mateUpdateDrainLive.ts";
import { ZeropsMateUpdate } from "./ZeropsMateUpdate.ts";

/**
 * The loopback updater protocol of readiness, drain and cancel (zcp `docs/mate-contract.md`, The updater seam): the zcp out there
 * reads 1, and `force` and the candidate change none of these answers. `exit` is protocol 2
 * (The updater seam), the updater's own route: a zcp that knows it knows this Mate by its version.
 */
const PROTOCOL = 1;
const EXIT_PROTOCOL = 2;

const DrainInput = Schema.Struct({
  version: Schema.String,
  deadlineMs: Schema.Literal(600000),
  automatic: Schema.Boolean,
  force: Schema.optional(Schema.Boolean),
});
const ExitInput = Schema.Union([
  Schema.Struct({
    protocol: Schema.Literal(EXIT_PROTOCOL),
    bootId: Schema.NonEmptyString,
  }),
  Schema.Struct({
    protocol: Schema.Literal(LOADER_PROTOCOL),
    bootId: Schema.NonEmptyString,
    attempt: Schema.NonEmptyString,
  }),
]);
const AttemptInput = Schema.Struct({
  protocol: Schema.Literal(LOADER_PROTOCOL),
  attempt: Schema.NonEmptyString,
});

/** The readiness blocker of a candidate boot: zcp's commit, not idleness, opens it. */
const CANDIDATE_BLOCKER = "candidate: awaiting the updater's verdict";

/**
 * The fence between the drain and zcp's exit, one per server process. `held`: a drain answered yes
 * and nothing has reopened admission since. `exiting`: the exit is latched, and admission never
 * opens again in this process. Every change of either runs in one synchronous step with the check
 * that allows it, so no exit lands between a drain's or a cancel's check and its effect.
 */
interface UpdateFence {
  held: boolean;
  exiting: boolean;
  /** The switch's attempt a protocol 3 exit latched for; `null`: latched by protocol 2 or an abandon. */
  exitAttempt?: string | null;
  /** The loader's commit of this candidate is under way or done: no abandon from here on. */
  committing: boolean;
  /** The loader abandoned this candidate: it ends. */
  abandoned: boolean;
  /** The commit under way's result, which a duplicate commit awaits. */
  commitResult?: Deferred.Deferred<boolean>;
}

/** Ends a drain's hold in the same step as the check that the exit is not latched; false if it is. */
const endHold = (fence: UpdateFence) =>
  Effect.sync(() => {
    if (fence.exiting) return false;
    fence.held = false;
    return true;
  });

/** nginx always stamps these headers. Only direct loopback zcp may hold admission. */
function isLocalUpdateRequest(
  address: string | undefined,
  headers: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    (address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1") &&
    headers["x-forwarded-for"] === undefined &&
    headers["x-real-ip"] === undefined &&
    headers.origin === undefined
  );
}
const local = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  return isLocalUpdateRequest(Option.getOrUndefined(request.remoteAddress), request.headers);
});
const refused = HttpServerResponse.empty({ status: 403 });

/**
 * A drain's yes keeps admission closed for the restart zcp then makes. When no restart follows
 * (zcp died, or its restart never came) admission opens again by itself once the drain's own
 * deadline has passed on this server's clock: longer than any wait zcp keeps between a yes and its
 * restart, so it never opens under a restart still coming. zcp's cancel, or its next drain, ends
 * that wait first.
 */
const MATE_UPDATE_REOPEN_AFTER_YES = MATE_UPDATE_DRAIN_DEADLINE;

/** One `wake` request to the loader's inbox (C4): the Mate turned idle behind a busy answer. */
const wakeLoader = (newId: Effect.Effect<string>) =>
  Effect.gen(function* () {
    const statePath = loaderAttempt()?.statePath;
    if (statePath === undefined) return;
    const id = yield* newId;
    return yield* Effect.try(() => writeLoaderRequest(statePath, { id, kind: "wake" }));
  }).pipe(
    Effect.andThen(Effect.logInfo("mate update: idle again; the loader is woken")),
    Effect.catch((cause) =>
      Effect.logWarning("mate update: the loader's wake was not written", cause),
    ),
  );

const drainRoute = (
  fence: UpdateFence,
  reopenAfterYes: FiberHandle.FiberHandle<void, never>,
  wakeWhenIdle: FiberHandle.FiberHandle<void, never>,
  newId: Effect.Effect<string>,
) =>
  HttpRouter.add(
    "POST",
    "/api/mate/update/drain",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      const request = yield* HttpServerRequest.HttpServerRequest;
      const input = yield* request.json.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(DrainInput)),
        Effect.option,
      );
      if (Option.isNone(input)) return HttpServerResponse.empty({ status: 400 });
      const { bootId } = yield* (yield* ServerEnvironment).getDescriptor;
      if (!(yield* endHold(fence)))
        return HttpServerResponse.jsonUnsafe({
          protocol: PROTOCOL,
          drained: false,
          bootId,
          why: "exiting for the update",
        });
      yield* FiberHandle.clear(reopenAfterYes);
      // A newer drain answers for itself: the wait behind an older busy answer ends here.
      yield* FiberHandle.clear(wakeWhenIdle);
      const drain = yield* makeMateUpdateDrain;
      const { drained, why, blockers, whenIdle } = yield* drain({
        automatic: input.value.automatic,
        force: input.value.force === true,
      });
      fence.held = drained;
      if (drained)
        yield* FiberHandle.run(
          reopenAfterYes,
          Effect.sleep(MATE_UPDATE_REOPEN_AFTER_YES).pipe(
            Effect.andThen(
              Effect.suspend(() => {
                if (fence.exiting) return Effect.void;
                fence.held = false;
                // A candidate stays closed whatever this opens (UpdateCandidate), until zcp commits.
                return Effect.logWarning(
                  "mate update: no restart followed the drain; reopening",
                ).pipe(Effect.andThen(reopenMateUpdateAdmission));
              }),
            ),
          ),
        );
      if (!drained && whenIdle !== undefined)
        yield* FiberHandle.run(wakeWhenIdle, whenIdle.pipe(Effect.andThen(wakeLoader(newId))));
      return HttpServerResponse.jsonUnsafe({
        protocol: PROTOCOL,
        drained,
        bootId,
        ...(why === undefined ? {} : { why }),
        // The loader's reading (rev 7): idle, or busy with what holds it.
        ...(loaderAttempt() === undefined
          ? {}
          : drained
            ? { state: "idle" }
            : { state: "busy", blockers: blockers ?? [] }),
      });
    }),
  );
const readinessRoute = (fence: UpdateFence) =>
  HttpRouter.add(
    "GET",
    "/api/mate/update/readiness",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      const readiness = yield* Effect.serviceOption(ServerCommandReadiness);
      if (Option.isSome(readiness)) yield* readiness.value.await;
      const environment = yield* ServerEnvironment;
      const { serverVersion: version, bootId } = yield* environment.getDescriptor;
      const facts = yield* readMateUpdateIdleFacts;
      const attempt = loaderAttempt();
      return HttpServerResponse.jsonUnsafe({
        protocol: PROTOCOL,
        version,
        bootId,
        ready: Option.isSome(readiness) && facts.idle && !isUpdateCandidate(),
        blockers: isUpdateCandidate() ? [...facts.blockers, CANDIDATE_BLOCKER] : facts.blockers,
        ...(attempt === undefined
          ? {}
          : loaderReadiness({
              attempt: attempt.id,
              dark: isDarkCandidate(),
              exitAttempt: fence.exitAttempt,
              schema: MATE_SCHEMA_GENERATION,
            })),
      });
    }),
  );
/**
 * zcp's call that no restart follows the drain it asked for: admission opens again now. zcp
 * records a postponement (or clears one) before it cancels, so the update line re-reads zcp's
 * local status then (§2.9 step 2) — in a fiber of the route layer's, never inside this answer:
 * zcp waits for the answer far shorter than a status read may take. A later cancel replaces an
 * unfinished re-read.
 */
const cancelRoute = (
  fence: UpdateFence,
  reopenAfterYes: FiberHandle.FiberHandle<void, never>,
  localReread: FiberHandle.FiberHandle<void, never>,
) =>
  HttpRouter.add(
    "POST",
    "/api/mate/update/cancel",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      if (!(yield* endHold(fence)))
        return HttpServerResponse.jsonUnsafe({ protocol: PROTOCOL, reopened: false });
      yield* FiberHandle.clear(reopenAfterYes);
      if (isUpdateCandidate()) {
        // A candidate the loader started is the loader's to commit or abandon: it stays closed.
        if (!cancelCommits({ candidate: true, attempt: loaderAttempt()?.id }))
          return HttpServerResponse.jsonUnsafe({ protocol: PROTOCOL, reopened: false });
        // A candidate's only cancel is zcp's commit (The updater seam): its migration stands from here on, so
        // the snapshot before it goes first; while it stays, the candidate stays closed.
        const dropped = yield* dropDatabaseSnapshots((yield* ServerConfig).dbPath).pipe(
          Effect.as(true),
          Effect.catchCause((cause) =>
            Effect.logError(
              "mate update: database snapshot not dropped; not committed",
              cause,
            ).pipe(Effect.as(false)),
          ),
        );
        if (!dropped) return HttpServerResponse.jsonUnsafe({ protocol: PROTOCOL, reopened: false });
        commitUpdateCandidate();
      }
      yield* reopenMateUpdateAdmission;
      yield* FiberHandle.run(localReread, (yield* ZeropsMateUpdate).readLocal);
      return HttpServerResponse.jsonUnsafe({ protocol: PROTOCOL, reopened: true });
    }),
  );

/**
 * zcp's fenced exit (The updater seam). The check and the latch run in one synchronous step, so no drain,
 * cancel or turn's admission lands between them. The answer goes out before the stop: the stop is
 * the runtime's own SIGTERM path (sockets close as a restart, stores close), and the process ends
 * with status 0, since this stop is the update's, not an interruption.
 */
const exitRoute = (fence: UpdateFence, reopenAfterYes: FiberHandle.FiberHandle<void, never>) =>
  HttpRouter.add(
    "POST",
    "/api/mate/update/exit",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      const request = yield* HttpServerRequest.HttpServerRequest;
      const input = yield* request.json.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(ExitInput)),
        Effect.option,
      );
      if (Option.isNone(input)) return HttpServerResponse.empty({ status: 400 });
      const { bootId } = yield* (yield* ServerEnvironment).getDescriptor;
      const body = input.value;
      const verdict = yield* Effect.sync(() => {
        const decided =
          body.protocol === LOADER_PROTOCOL
            ? exitVerdict({
                ownBootId: bootId ?? "",
                askedBootId: body.bootId,
                drainHeld: fence.held,
                latched: fence.exiting ? (fence.exitAttempt ?? null) : undefined,
                askedAttempt: body.attempt,
              })
            : mateUpdateExitVerdict({
                ownBootId: bootId ?? "",
                askedBootId: body.bootId,
                drainHeld: fence.held,
                exiting: fence.exiting,
              });
        const first = decided.exiting && !fence.exiting;
        if (first) fence.exitAttempt = body.protocol === LOADER_PROTOCOL ? body.attempt : null;
        if (decided.exiting) fence.exiting = true;
        return { decided, first };
      });
      if (!verdict.decided.exiting)
        return body.protocol === LOADER_PROTOCOL
          ? HttpServerResponse.jsonUnsafe({ why: verdict.decided.why }, { status: 409 })
          : HttpServerResponse.jsonUnsafe(
              { protocol: EXIT_PROTOCOL, exiting: false, why: verdict.decided.why },
              { status: 409 },
            );
      if (verdict.first) {
        yield* FiberHandle.clear(reopenAfterYes);
        yield* Effect.logInfo("mate update: exiting for zcp's update");
        yield* exitForUpdate;
      }
      return body.protocol === LOADER_PROTOCOL
        ? HttpServerResponse.jsonUnsafe({ exiting: true })
        : HttpServerResponse.jsonUnsafe({ protocol: EXIT_PROTOCOL, exiting: true });
    }),
  );
/**
 * The update's stop: the runtime's own SIGTERM path (sockets close as a restart, stores close), and
 * the process ends with status 0, since this stop is the update's, not an interruption.
 */
const exitForUpdate = Effect.sync(() => {
  process.once("exit", () => {
    process.exitCode = 0;
  });
  setImmediate(() => process.kill(process.pid, "SIGTERM"));
});

const readAttemptInput = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  return yield* request.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(AttemptInput)),
    Effect.option,
  );
});

const conflict = (why: string) => HttpServerResponse.jsonUnsafe({ why }, { status: 409 });

/**
 * The loader's commit of this candidate (C3c), idempotent: the snapshots dropped, then the candidate opens (link, admission, delivery, outbox, setup). A failure before the
 * open leaves it dark; the loader repeats the commit.
 */
const commitRoute = (fence: UpdateFence) =>
  HttpRouter.add(
    "POST",
    "/api/mate/update/commit",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      const input = yield* readAttemptInput;
      if (Option.isNone(input)) return HttpServerResponse.empty({ status: 400 });
      const own = loaderAttempt()?.id;
      const verdict = yield* Effect.sync(() => {
        const decided = commitVerdict({
          own,
          asked: input.value.attempt,
          dark: isDarkCandidate(),
          abandoned: fence.abandoned,
          committing: fence.committing,
        });
        if (decided.kind === "act") {
          fence.committing = true;
          fence.commitResult = Deferred.makeUnsafe<boolean>();
        }
        return decided;
      });
      if (verdict.kind === "refuse") return conflict(verdict.why);
      if (verdict.kind === "done") return HttpServerResponse.jsonUnsafe({ committed: true });
      if (verdict.kind === "await") {
        const first = fence.commitResult;
        const committed = first === undefined ? false : yield* Deferred.await(first);
        return committed
          ? HttpServerResponse.jsonUnsafe({ committed: true })
          : HttpServerResponse.jsonUnsafe(
              { why: "the snapshots were not dropped" },
              { status: 500 },
            );
      }
      const result = fence.commitResult!;
      const dbPath = (yield* ServerConfig).dbPath;
      const marked = yield* dropDatabaseSnapshots(dbPath).pipe(
        Effect.as(true),
        Effect.catchCause((cause) =>
          Effect.logError("mate update: snapshots not dropped; still dark", cause).pipe(
            Effect.as(false),
          ),
        ),
      );
      if (!marked) {
        fence.committing = false;
        yield* Deferred.succeed(result, false);
        return HttpServerResponse.jsonUnsafe(
          { why: "the snapshots were not dropped" },
          { status: 500 },
        );
      }
      commitUpdateCandidate();
      yield* Deferred.succeed(result, true);
      yield* Effect.logInfo(`mate update: attempt ${input.value.attempt} committed; opening`);
      if (!fence.held && !fence.exiting) yield* reopenMateUpdateAdmission;
      return HttpServerResponse.jsonUnsafe({ committed: true });
    }),
  );

/**
 * The loader's abandon of this candidate (C3c): the answer, then the update's stop. The database
 * comes back at the next start, which restores the snapshot whose schema key it finds.
 */
const abandonRoute = (fence: UpdateFence, reopenAfterYes: FiberHandle.FiberHandle<void, never>) =>
  HttpRouter.add(
    "POST",
    "/api/mate/update/abandon",
    Effect.gen(function* () {
      if (!(yield* local)) return refused;
      const input = yield* readAttemptInput;
      if (Option.isNone(input)) return HttpServerResponse.empty({ status: 400 });
      const verdict = yield* Effect.sync(() => {
        const decided = abandonVerdict({
          own: loaderAttempt()?.id,
          asked: input.value.attempt,
          dark: isDarkCandidate() && !fence.committing,
          abandoned: fence.abandoned,
        });
        if (decided.kind === "act") {
          fence.abandoned = true;
          if (!fence.exiting) fence.exitAttempt = null;
          fence.exiting = true;
        }
        return decided;
      });
      if (verdict.kind === "refuse") return conflict(verdict.why);
      if (verdict.kind === "act") {
        yield* FiberHandle.clear(reopenAfterYes);
        yield* Effect.logWarning(`mate update: attempt ${input.value.attempt} abandoned; exiting`);
        yield* exitForUpdate;
      }
      return HttpServerResponse.jsonUnsafe({ abandoned: true });
    }),
  );

/**
 * A dark candidate (C3c, audit F3): every HTTP request but the loader's routes waits for the
 * commit, then gets its answer, so no person, client or HQ reaches a server nobody committed and
 * nothing they sent is refused. An abandon ends the process and the held request with it.
 */
export const holdWhileDark = <A, E, R>(url: string, answer: Effect.Effect<A, E, R>) =>
  answersStarting(isDarkCandidate(), url)
    ? awaitUpdateCommitted.pipe(Effect.andThen(answer))
    : answer;

export const loaderDarkLayer = HttpRouter.middleware(
  (httpEffect) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
      holdWhileDark(request.url, httpEffect),
    ),
  { global: true },
);

export const mateUpdateRouteLayer = Layer.unwrap(
  Effect.gen(function* () {
    const [reopenAfterYes, localReread, wakeWhenIdle] = yield* Effect.all([
      FiberHandle.make<void, never>(),
      FiberHandle.make<void, never>(),
      FiberHandle.make<void, never>(),
    ]);
    const secureRandom = yield* SecureRandom.SecureRandom;
    const newId = secureRandom.uuidV4().pipe(Effect.orDie);
    const fence: UpdateFence = { held: false, exiting: false, committing: false, abandoned: false };
    if (isUpdateCandidate())
      yield* Effect.logInfo("mate update: a candidate boot; admission closed until zcp commits");
    return Layer.mergeAll(
      drainRoute(fence, reopenAfterYes, wakeWhenIdle, newId),
      readinessRoute(fence),
      cancelRoute(fence, reopenAfterYes, localReread),
      exitRoute(fence, reopenAfterYes),
      commitRoute(fence),
      abandonRoute(fence, reopenAfterYes),
    );
  }),
);
