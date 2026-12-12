import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ServerConfig } from "../config.ts";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import { ServerCommandReadiness } from "../spi/serverCommandReadiness.ts";
import { MATE_UPDATE_DRAIN_DEADLINE, mateUpdateExitVerdict } from "./mateUpdateDrain.ts";
import { commitUpdateCandidate, isUpdateCandidate } from "../update/UpdateCandidate.ts";
import { dropDatabaseSnapshots } from "./mateUpdateDatabase.ts";
import {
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
const ExitInput = Schema.Struct({
  protocol: Schema.Literal(EXIT_PROTOCOL),
  bootId: Schema.NonEmptyString,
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

const drainRoute = (fence: UpdateFence, reopenAfterYes: FiberHandle.FiberHandle<void, never>) =>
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
      const drain = yield* makeMateUpdateDrain;
      const { drained, why } = yield* drain({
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
      return HttpServerResponse.jsonUnsafe({
        protocol: PROTOCOL,
        drained,
        bootId,
        ...(why === undefined ? {} : { why }),
      });
    }),
  );
const readinessRoute = HttpRouter.add(
  "GET",
  "/api/mate/update/readiness",
  Effect.gen(function* () {
    if (!(yield* local)) return refused;
    const readiness = yield* Effect.serviceOption(ServerCommandReadiness);
    if (Option.isSome(readiness)) yield* readiness.value.await;
    const environment = yield* ServerEnvironment;
    const { serverVersion: version, bootId } = yield* environment.getDescriptor;
    const facts = yield* readMateUpdateIdleFacts;
    return HttpServerResponse.jsonUnsafe({
      protocol: PROTOCOL,
      version,
      bootId,
      ready: Option.isSome(readiness) && facts.idle && !isUpdateCandidate(),
      blockers: isUpdateCandidate() ? [...facts.blockers, CANDIDATE_BLOCKER] : facts.blockers,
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
      const verdict = yield* Effect.sync(() => {
        const decided = mateUpdateExitVerdict({
          ownBootId: bootId ?? "",
          askedBootId: input.value.bootId,
          drainHeld: fence.held,
          exiting: fence.exiting,
        });
        const first = decided.exiting && !fence.exiting;
        if (decided.exiting) fence.exiting = true;
        return { decided, first };
      });
      if (!verdict.decided.exiting)
        return HttpServerResponse.jsonUnsafe(
          { protocol: EXIT_PROTOCOL, exiting: false, why: verdict.decided.why },
          { status: 409 },
        );
      if (verdict.first) {
        yield* FiberHandle.clear(reopenAfterYes);
        yield* Effect.logInfo("mate update: exiting for zcp's update");
        yield* Effect.sync(() => {
          process.once("exit", () => {
            process.exitCode = 0;
          });
          setImmediate(() => process.kill(process.pid, "SIGTERM"));
        });
      }
      return HttpServerResponse.jsonUnsafe({ protocol: EXIT_PROTOCOL, exiting: true });
    }),
  );
export const mateUpdateRouteLayer = Layer.unwrap(
  Effect.gen(function* () {
    const [reopenAfterYes, localReread] = yield* Effect.all([
      FiberHandle.make<void, never>(),
      FiberHandle.make<void, never>(),
    ]);
    const fence: UpdateFence = { held: false, exiting: false };
    if (isUpdateCandidate())
      yield* Effect.logInfo("mate update: a candidate boot; admission closed until zcp commits");
    return Layer.mergeAll(
      drainRoute(fence, reopenAfterYes),
      readinessRoute,
      cancelRoute(fence, reopenAfterYes, localReread),
      exitRoute(fence, reopenAfterYes),
    );
  }),
);
