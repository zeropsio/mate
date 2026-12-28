import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { MateEngine } from "../engine/MateEngine.ts";
import { KNOWN_ENGINE_MIGRATION_ID } from "../engine/layer.ts";
import { KNOWN_MIGRATION_ID } from "../persistence/Migrations.ts";
import { schemaGeneration } from "./mateLoaderSwitch.ts";
import { RpcUpdateAdmission } from "../RpcUpdateAdmission.ts";
import { ProviderUpdateSafety } from "../spi/ProviderUpdateSafety.ts";
import { TerminalManager } from "../terminal/Manager.ts";
import { CrewEngine } from "./crew/CrewEngine.ts";
import { Designs } from "./design/Designs.ts";
import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { loaderAttempt } from "../update/UpdateCandidate.ts";
import {
  DESIGN_UNSAVED,
  drainMateUpdate,
  crewHoldOf,
  holdUntilNextDrain,
  joinUpdateIdleFacts,
  joinUpdateOwners,
  stoppableFirst,
  updateHeldWhy,
  type UpdateOwnerFacts,
} from "./mateUpdateDrain.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";

/** The schema generation this server's migrations bring the database to (design C12). */
export const MATE_SCHEMA_GENERATION = schemaGeneration({
  main: KNOWN_MIGRATION_ID,
  engine: KNOWN_ENGINE_MIGRATION_ID,
});

/** The drain and its loopback readiness report read the same actual owners. */
const readMateUpdateOwners = Effect.gen(function* () {
  const engine = yield* MateEngine;
  const terminals = yield* TerminalManager;
  const engineDrain = engine.updateDrain;
  const safety = Option.getOrUndefined(yield* Effect.serviceOption(ProviderUpdateSafety));
  const rpc = Option.getOrUndefined(yield* Effect.serviceOption(RpcUpdateAdmission));
  const crew = Option.getOrUndefined(yield* Effect.serviceOption(CrewEngine));
  const logins = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsAgentLogin));
  const designs = Option.getOrUndefined(yield* Effect.serviceOption(Designs));
  const unknown = (owner: string) =>
    Effect.succeed({ idle: false, blockers: [`${owner} state unknown`] });
  // The engine first: the provider threads its proof leaves to the restart hold no update.
  const proof = yield* (
    engineDrain?.facts ??
    Effect.succeed({
      idle: false,
      blockers: ["engine state unknown"],
      leftToRestart: new Set<string>(),
    })
  );
  const owners = yield* Effect.all({
    terminals: terminals.updateDrain?.facts ?? unknown("terminal"),
    provider: safety?.facts(proof.leftToRestart) ?? unknown("provider"),
    clients: rpc?.facts ?? unknown("client admission"),
    crew: crew?.updateFacts ?? unknown("crew"),
  });
  const loginBlockers =
    logins === undefined
      ? ["agent login state unknown"]
      : Object.values(yield* logins.latest).flatMap((login) =>
          login !== undefined && !["succeeded", "failed", "cancelled"].includes(login.phase)
            ? ["agent login in progress"]
            : [],
        );
  // A server that keeps no designs has none unsaved.
  const unsaved = designs === undefined ? false : (yield* designs.updateFacts).unsaved;
  return {
    engine: proof,
    ...owners,
    logins: { idle: loginBlockers.length === 0, blockers: loginBlockers },
    designs: { idle: !unsaved, blockers: unsaved ? [DESIGN_UNSAVED] : [] },
  } satisfies UpdateOwnerFacts;
});

export const readMateUpdateIdleFacts = Effect.map(readMateUpdateOwners, joinUpdateOwners);

/**
 * The one update drain over the Mate's actual owners: zcp's loopback `drain` route runs it before
 * zcp restarts the Mate. Built where the owners are provided; each run reads them from there.
 */
export const makeMateUpdateDrain = Effect.gen(function* () {
  const owners = yield* Effect.context<MateEngine | TerminalManager>();
  // The gate passed on a loader's attempt (handover.ts refuses MATE_LOADER=1 without one).
  const underLoader = loaderAttempt() !== undefined;
  return (input: {
    readonly automatic: boolean;
    /** An operator's forced update: overridable blockers pass (forcedUpdateFacts). */
    readonly force: boolean;
  }): Effect.Effect<{
    readonly drained: boolean;
    readonly why?: string;
    /** What the drain last waited on. */
    readonly blockers?: ReadonlyArray<string>;
    /**
     * Under the loader, after busy: holds the crew while that helps (crewHoldOf), runs `wake` once
     * the Mate is idle (and quiet, when automatic), and keeps the hold as it stands then until a
     * newer drain interrupts it or its bound.
     */
    readonly whenIdle?: (wake: Effect.Effect<void>) => Effect.Effect<void>;
  }> =>
    Effect.gen(function* () {
      const engine = yield* MateEngine;
      const terminals = yield* TerminalManager;
      const safety = Option.getOrUndefined(yield* Effect.serviceOption(ProviderUpdateSafety));
      const engineDrain = engine.updateDrain;
      const subscribeChanges = engineDrain?.subscribeChanges;
      if (
        engineDrain === undefined ||
        terminals.updateDrain === undefined ||
        safety === undefined ||
        subscribeChanges === undefined
      ) {
        return { drained: false };
      }
      const crew = Option.getOrUndefined(yield* Effect.serviceOption(CrewEngine));
      const logins = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsAgentLogin));
      const rpcAdmission = Option.getOrUndefined(yield* Effect.serviceOption(RpcUpdateAdmission));
      const designs = Option.getOrUndefined(yield* Effect.serviceOption(Designs));
      const terminalDrain = terminals.updateDrain;
      // Every owner's change wakes a wait: the drain's, and under the loader the wait behind busy.
      const watchChanges = Effect.gen(function* () {
        const changed = yield* Queue.unbounded<void>();
        const offer = Effect.sync(() => {
          Queue.offerUnsafe(changed, undefined);
        });
        if (crew?.subscribeUpdateChanges !== undefined)
          yield* (yield* crew.subscribeUpdateChanges).changes.pipe(
            Stream.runForEach(() => offer),
            Effect.forkChild,
          );
        if (logins !== undefined)
          yield* logins.changes.pipe(
            Stream.runForEach(() => offer),
            Effect.forkChild,
          );
        yield* (yield* safety.subscribeChanges).changes.pipe(
          Stream.runForEach(() => offer),
          Effect.forkChild,
        );
        if (designs !== undefined)
          yield* designs.updateChanges.pipe(
            Stream.runForEach(() => offer),
            Effect.forkChild,
          );
        if (rpcAdmission !== undefined)
          yield* (yield* rpcAdmission.subscribeChanges).changes.pipe(
            Stream.runForEach(() => offer),
            Effect.forkChild,
          );
        yield* (yield* subscribeChanges).changes.pipe(
          Stream.runForEach(() => offer),
          Effect.forkChild,
        );
        yield* Effect.acquireRelease(
          terminals.subscribe(() => offer),
          (unsubscribe) => Effect.sync(unsubscribe),
        );
        return Queue.take(changed);
      });
      // A crewmate's conversation is named by its crewmate, and its work is the crew's own.
      const crewmates = Effect.map(
        crew?.inventory?.snapshot ?? Effect.succeed([]),
        (crews) =>
          new Map(
            crews.flatMap((frame) =>
              frame.crewmates.flatMap((crewmate) =>
                crewmate.conversationId === undefined
                  ? []
                  : [[crewmate.conversationId, crewmate.displayName] as const],
              ),
            ),
          ),
      );
      const facts = Effect.gen(function* () {
        const read = yield* readMateUpdateOwners.pipe(
          Effect.provideService(MateEngine, engine),
          Effect.provideService(TerminalManager, terminals),
        );
        const owners = input.force ? { ...read, engine: forcedUpdateFacts(read.engine) } : read;
        const crewConversations = new Set((yield* crewmates).keys());
        return {
          ...joinUpdateOwners(owners),
          crewHold: crewHoldOf({ update: input, owners, crew: crewConversations }),
        };
      });
      const quietFacts = Effect.all([
        facts,
        engineDrain.lastTurnEndedAt ?? Effect.succeed(undefined),
        designs === undefined ? Effect.succeed(undefined) : designs.updateFacts,
      ]).pipe(
        Effect.map(([idle, lastTurnEndedAt, drawn]) => ({
          ...idle,
          lastTurnEndedAt,
          lastStepAt: drawn?.lastStepAt,
        })),
      );
      // Under the loader a busy answer leaves this wait, the crew held while that helps, to wake it
      // once the Mate is idle (rev 7).
      const whenIdle = (wake: Effect.Effect<void>) =>
        Effect.scoped(
          Effect.gen(function* () {
            const changed = yield* watchChanges;
            yield* holdUntilNextDrain({
              changed,
              quiet: input.automatic
                ? quietFacts
                : facts.pipe(Effect.map((idle) => ({ ...idle, lastTurnEndedAt: undefined }))),
              hold: engineDrain.hold,
              release: engineDrain.release,
              wake,
            });
          }),
        );
      return yield* Effect.scoped(
        Effect.gen(function* () {
          const changed = yield* watchChanges;
          const answer = yield* drainMateUpdate({
            // Only the idle facts decide: the loader's run asked HQ's policy before it drained, and
            // an operator's crossing is a person's word (design section 16: no policy as input).
            hold: engineDrain.hold,
            release: engineDrain.release,
            begin: (rpcAdmission?.begin ?? Effect.void).pipe(
              Effect.andThen(engineDrain.begin),
              Effect.andThen(terminalDrain.begin),
            ),
            cancel: engineDrain.cancel.pipe(
              Effect.andThen(terminalDrain.cancel),
              Effect.andThen(rpcAdmission?.cancel ?? Effect.void),
            ),
            facts: terminalDrain.quiesce.pipe(Effect.andThen(facts)),
            // The final idle proof: from its start a person's answer is refused, so none goes into
            // a turn the restart cuts after the proof; a proof that does not hold takes them again.
            quiesce: engineDrain.quiesce({ force: input.force }).pipe(
              Effect.tap((native) => (native.idle ? engineDrain.seal : Effect.void)),
              Effect.flatMap((native) =>
                facts.pipe(
                  Effect.map((process) => {
                    const settled = joinUpdateIdleFacts(native, process);
                    return input.force ? forcedUpdateFacts(settled) : settled;
                  }),
                ),
              ),
              Effect.tap((settled) => (settled.idle ? Effect.void : engineDrain.unseal)),
            ),
            changed,
            atOnce: underLoader,
            // Only the organization's automatic update waits for quiet: the person's own runs now.
            ...(input.automatic ? { quiet: quietFacts } : {}),
          });
          if (answer.drained) return { drained: true };
          const names = yield* crewmates;
          const why = updateHeldWhy(answer.waitedOn, (id) => names.get(id));
          return {
            drained: false,
            ...(why === undefined ? {} : { why }),
            blockers: stoppableFirst(answer.waitedOn),
            ...(underLoader ? { whenIdle } : {}),
          };
        }),
      ).pipe(
        // A busy answer that never reached its caller hands the crew hold to nobody: let it go.
        Effect.onExit((exit) => (Exit.isFailure(exit) ? engineDrain.release : Effect.void)),
      );
    }).pipe(Effect.provideContext(owners));
});

/**
 * Opens admission an update drain closed (the engine's, the terminals' and the clients') and lets
 * the crew's turns it held go.
 */
export const reopenMateUpdateAdmission = Effect.flatMap(
  Effect.all([MateEngine, TerminalManager, Effect.serviceOption(RpcUpdateAdmission)]),
  ([engine, terminals, rpcAdmission]) =>
    (engine.updateDrain?.cancel ?? Effect.void).pipe(
      Effect.andThen(engine.updateDrain?.release ?? Effect.void),
      Effect.andThen(terminals.updateDrain?.cancel ?? Effect.void),
      Effect.andThen(Option.isSome(rpcAdmission) ? rpcAdmission.value.cancel : Effect.void),
    ),
);
