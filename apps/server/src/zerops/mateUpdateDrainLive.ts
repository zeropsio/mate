import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import { MateEngine } from "../engine/MateEngine.ts";
import { ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID } from "../engine/layer.ts";
import { KNOWN_MIGRATION_ID, MIGRATIONS_TABLE } from "../persistence/Migrations.ts";
import { schemaGeneration } from "./mateLoaderSwitch.ts";
import { RpcUpdateAdmission } from "../RpcUpdateAdmission.ts";
import { ProviderUpdateSafety } from "../spi/ProviderUpdateSafety.ts";
import { TerminalManager } from "../terminal/Manager.ts";
import { CrewEngine } from "./crew/CrewEngine.ts";
import { automaticUpdateAllowed, MateAutoUpdatePolicy } from "./MateAutoUpdatePolicy.ts";
import { forcedUpdateFacts } from "../update/NativeResume.ts";
import {
  drainAllowed,
  drainMateUpdate,
  joinUpdateIdleFacts,
  updateHeldWhy,
} from "./mateUpdateDrain.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";

/** The schema generation this server's migrations bring the database to (design C12). */
export const MATE_SCHEMA_GENERATION = schemaGeneration({
  main: KNOWN_MIGRATION_ID,
  engine: KNOWN_ENGINE_MIGRATION_ID,
});

/**
 * The loader's selfcheck (C3c), read only: the database answers, both migration chains reached what
 * this server knows, the engine is constructed. Undefined when all hold, else the part that failed.
 */
export const readMateSelfcheck = Effect.gen(function* () {
  const sql = yield* Effect.serviceOption(SqlClient.SqlClient);
  if (Option.isNone(sql)) return { failed: "database", why: "no database client" } as const;
  const highest = (table: string) =>
    sql.value
      .unsafe<{ id: number | null }>(`SELECT MAX(migration_id) AS id FROM "${table}"`)
      .pipe(Effect.map((rows) => Number(rows[0]?.id ?? 0)));
  const applied = yield* Effect.all({
    main: highest(MIGRATIONS_TABLE),
    engine: highest(ENGINE_MIGRATIONS_TABLE),
  }).pipe(Effect.result);
  if (applied._tag === "Failure")
    return { failed: "database", why: String(applied.failure) } as const;
  const { main, engine } = applied.success;
  if (main < KNOWN_MIGRATION_ID || engine < KNOWN_ENGINE_MIGRATION_ID)
    return {
      failed: "migrations",
      why: `applied ${main}-${engine}, known ${KNOWN_MIGRATION_ID}-${KNOWN_ENGINE_MIGRATION_ID}`,
    } as const;
  if (Option.isNone(yield* Effect.serviceOption(MateEngine)))
    return { failed: "engine", why: "the engine is not constructed" } as const;
  return undefined;
});

/** The drain and its loopback readiness report read the same actual owners. */
export const readMateUpdateIdleFacts = Effect.gen(function* () {
  const engine = yield* MateEngine;
  const terminals = yield* TerminalManager;
  const engineDrain = engine.updateDrain;
  const safety = Option.getOrUndefined(yield* Effect.serviceOption(ProviderUpdateSafety));
  const rpc = Option.getOrUndefined(yield* Effect.serviceOption(RpcUpdateAdmission));
  const crew = Option.getOrUndefined(yield* Effect.serviceOption(CrewEngine));
  const logins = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsAgentLogin));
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
  const owners = yield* Effect.all([
    Effect.succeed(proof),
    terminals.updateDrain?.facts ?? unknown("terminal"),
    safety?.facts(proof.leftToRestart) ?? unknown("provider"),
    rpc?.facts ?? unknown("client admission"),
    crew?.updateFacts ?? unknown("crew"),
  ]);
  const loginBlockers =
    logins === undefined
      ? ["agent login state unknown"]
      : Object.values(yield* logins.latest).flatMap((login) =>
          login !== undefined && !["succeeded", "failed", "cancelled"].includes(login.phase)
            ? ["agent login in progress"]
            : [],
        );
  return joinUpdateIdleFacts(...owners, {
    idle: loginBlockers.length === 0,
    blockers: loginBlockers,
  });
});

/**
 * The one update drain over the Mate's actual owners: zcp's loopback `drain` route runs it before
 * zcp restarts the Mate. Built where the owners are provided; each run reads them from there.
 */
export const makeMateUpdateDrain = Effect.gen(function* () {
  const owners = yield* Effect.context<MateEngine | TerminalManager>();
  // The release loader starts its slots with MATE_LOADER=1 (handover.ts refuses it without a gate).
  const underLoader = Option.isSome(
    yield* Config.String("MATE_LOADER").pipe(Config.option, Effect.orDie),
  );
  return (input: {
    readonly automatic: boolean;
    /** An operator's forced update: overridable blockers pass (forcedUpdateFacts). */
    readonly force: boolean;
  }): Effect.Effect<{ readonly drained: boolean; readonly why?: string }> =>
    Effect.gen(function* () {
      const engine = yield* MateEngine;
      const terminals = yield* TerminalManager;
      const safety = Option.getOrUndefined(yield* Effect.serviceOption(ProviderUpdateSafety));
      const engineDrain = engine.updateDrain;
      const policyOption = yield* Effect.serviceOption(MateAutoUpdatePolicy);
      const policy = Option.getOrUndefined(policyOption);
      const mateKey = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsMateKey));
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
      const terminalDrain = terminals.updateDrain;
      const changed = yield* Queue.unbounded<void>();
      const offer = Effect.sync(() => {
        Queue.offerUnsafe(changed, undefined);
      });
      return yield* Effect.scoped(
        Effect.gen(function* () {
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
          const facts = readMateUpdateIdleFacts.pipe(
            Effect.provideService(MateEngine, engine),
            Effect.provideService(TerminalManager, terminals),
            Effect.map((read) => (input.force ? forcedUpdateFacts(read) : read)),
          );
          const answer = yield* drainMateUpdate({
            // An automatic ask goes only on HQ's word now that the organisation allows it, HQ
            // silent postponing it, except in an unclaimed pool item, which no organisation owns.
            // Under the loader its run asked HQ already: only the idle facts count.
            allowed: drainAllowed({
              automatic: input.automatic,
              underLoader,
              ask: Effect.all([
                mateKey?.pooled ?? Effect.succeed(false),
                policy?.ask ?? Effect.succeedNone,
              ]).pipe(Effect.map(([pooled, value]) => automaticUpdateAllowed(pooled, value))),
            }),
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
            changed: Queue.take(changed),
            // Only the organization's automatic update waits for quiet: the person's own runs now.
            ...(input.automatic
              ? {
                  quiet: Effect.all([
                    facts,
                    engineDrain.lastTurnEndedAt ?? Effect.succeed(undefined),
                  ]).pipe(Effect.map(([idle, lastTurnEndedAt]) => ({ ...idle, lastTurnEndedAt }))),
                }
              : {}),
          });
          if (answer.drained) return { drained: true };
          // A crewmate's conversation is named by its crewmate; any other goes unnamed.
          const crews = crew?.inventory === undefined ? [] : yield* crew.inventory.snapshot;
          const names = new Map(
            crews.flatMap((frame) =>
              frame.crewmates.flatMap((crewmate) =>
                crewmate.conversationId === undefined
                  ? []
                  : [[crewmate.conversationId, crewmate.displayName] as const],
              ),
            ),
          );
          const why = updateHeldWhy(answer.waitedOn, (id) => names.get(id));
          return why === undefined ? { drained: false } : { drained: false, why };
        }),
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
