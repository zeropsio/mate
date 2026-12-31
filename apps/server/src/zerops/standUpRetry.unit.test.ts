import { expect, it } from "@effect/vitest";
import { type RunEnd, ZeropsUserId, wakeId } from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { MateEngine } from "../engine/MateEngine.ts";
import { EngineStoreError } from "../engine/store/EngineStore.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import Migration0056 from "../persistence/Migrations/056_ZeropsStandUp.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { ServerCommandReadiness } from "../spi/serverCommandReadiness.ts";
import { layer as setupLayer, ZeropsSetup, ZeropsSetupReads } from "./ZeropsSetup.ts";
import { layer as receiptLayer } from "./ZeropsStandUpReceipt.ts";
import { parseZcpStatus, ZeropsZcpStatus } from "./ZeropsZcpStatus.ts";

const ANA = ZeropsUserId.make("ana");
const PROJECT = "project-1";

/** A Mate's database and engine, which outlive each start of its server. */
const makeMate = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* Migration0056;
  const wakes: Array<{ readonly key: string; readonly startedBy: string }> = [];
  const runs = new Map<string, "refused" | "completed">();
  const facts = {
    signedIn: true,
    agentTaken: true,
    wakesRead: true,
    spoken: false,
    archived: false,
    zcp: undefined as object | undefined,
  };
  const hq = { reached: Effect.void, answers: Effect.void as Effect.Effect<void> };
  const engine = MateEngine.of({
    ...inertMateEngine,
    conversations: Effect.sync(
      () =>
        ({
          views:
            facts.spoken || facts.archived
              ? [
                  {
                    conversationId: "main",
                    archived: facts.archived,
                    lastPerson: facts.spoken ? { at: 1 } : null,
                    ...(facts.zcp === undefined
                      ? {}
                      : { agent: { instanceId: "claudeAgent", profile: { kind: "mate" } } }),
                  },
                ]
              : [],
          unread: [],
          complete: true,
        }) as never,
    ),
    deliver: (id, command) =>
      Effect.sync(() => {
        if (id === "main" && command._tag === "Unarchive") facts.archived = false;
        return { _tag: "Accepted", seq: 1 } as const;
      }),
    assignAgent: () => Effect.sync(() => facts.agentTaken && !facts.archived),
    wake: (asked) =>
      Effect.sync(() => {
        const startedBy = asked.principal.kind === "standup" ? asked.principal.startedBy : "";
        wakes.push({ key: asked.key, startedBy });
        const id = wakeId(asked.conversationId, asked.kind, asked.key);
        if (facts.zcp !== undefined) runs.set(id, "completed");
        return { wakeId: id };
      }),
    wakeHeld: (_kind, key) =>
      Effect.suspend(() =>
        facts.wakesRead
          ? Effect.succeed(wakes.some((wake) => wake.key === key))
          : Effect.fail(new EngineStoreError({ operation: "wakes.held", cause: "unread" })),
      ),
    runOf: (find) =>
      Effect.sync(() => {
        const outcome = "wakeId" in find ? runs.get(find.wakeId) : undefined;
        if (outcome === undefined) return undefined;
        const refused = outcome === "refused";
        return {
          runId: "run-1",
          end: (refused
            ? { kind: "failed", reason: "not signed in" }
            : { kind: "completed" }) as unknown as RunEnd,
          source: null,
          principal: { kind: "standup", startedBy: ANA },
          reachedAgent: !refused,
        } as never;
      }),
  });
  const reads = ZeropsSetupReads.of({
    hq: Effect.succeed({ kind: "linked" }),
    mate: Effect.suspend(() => Effect.andThen(hq.reached, hq.answers)).pipe(
      Effect.as({ standupRequestedBy: ANA } as never),
    ),
    signers: Effect.succeed({ "claude-code": ANA } as never),
    agents: Effect.sync(
      () =>
        [
          {
            agentId: "claude-code",
            credPresent: true,
            flagOAuth: facts.signedIn,
            flagToken: false,
            providerAuth: facts.signedIn ? "authenticated" : "unknown",
            state: facts.signedIn ? "authorized" : "not-authorized",
          },
        ] as never,
    ),
    serviceVariables: Effect.succeed(["MATE_SETUP"]),
    processGone: () => Effect.succeed(false),
    providers: Effect.succeed([]),
    defaultModel: Effect.succeed(null),
    automatedModel: Effect.never,
    takePersona: () => Effect.void,
    changes: [Stream.never],
  });
  const config = Layer.effect(
    ServerConfig.ServerConfig,
    Effect.map(ServerConfig.ServerConfig, (base) =>
      ServerConfig.make({ ...base, zerops: { projectId: PROJECT } as never }),
    ),
  ).pipe(Layer.provide(ServerConfig.layerTest("/work", { prefix: "stand-up-retry-" })));
  const server = setupLayer.pipe(
    Layer.provide([
      config,
      receiptLayer,
      SecureRandom.layerWebCrypto,
      Layer.succeed(SqlClient.SqlClient, sql),
      Layer.succeed(MateEngine, engine),
      Layer.succeed(ZeropsSetupReads, reads),
      Layer.succeed(ProjectionSnapshotQuery, {
        getActiveProjectByWorkspaceRoot: () => Effect.succeed(Option.none()),
      } as never),
      Layer.succeed(ServerCommandReadiness, { await: Effect.void } as never),
      Layer.succeed(
        ZeropsZcpStatus,
        ZeropsZcpStatus.of({
          named: false,
          current: Effect.sync(
            () => facts.zcp && parseZcpStatus({ version: 1, standup: facts.zcp }),
          ),
          changes: Effect.succeed({ next: Effect.never }),
        }),
      ),
    ]),
    Layer.provide(NodeServices.layer),
  );
  return {
    wakes,
    runs,
    facts,
    hq,
    /** One start of the server, up to its first look's end, then `use`. */
    start: <A, E>(use: (setup: ZeropsSetup["Service"]) => Effect.Effect<A, E>) =>
      Effect.gen(function* () {
        const setup = yield* ZeropsSetup;
        yield* Effect.raceFirst(setup.finished, setup.nextLook);
        return yield* use(setup);
      }).pipe(Effect.provide(server, { local: true })),
    claimed: (userId: string) =>
      sql`INSERT INTO zerops_stand_ups (project_id, thread_id, command_id, user_id, source, started_at)
        VALUES (${PROJECT}, 'main', 'command-1', ${userId}, 'server:claimed', '2026-12-28T12:00:00Z')`,
    row: Effect.map(
      sql<{ readonly user: string; readonly source: string }>`
        SELECT user_id AS "user", source FROM zerops_stand_ups`,
      (rows) => rows[0],
    ),
    sql,
  };
});
const COMMAND_WAKE = wakeId("main" as never, "standup", "command-1");
const standUpStep = (setup: ZeropsSetup["Service"]) =>
  Effect.map(setup.document, (document) => document.steps.find((step) => step.id === "standup"));
const database = NodeSqliteClient.layer({ filename: ":memory:" });

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (armed.success) { → if (armed.success && (yield* recordedRun(resuming)) !== undefined) {
it.effect(
  "RH-STANDUPONCE: A server that restarts after it armed the stand-up and before it recorded so arms no second one, whether or not the first has started its run; breaks: the agent gets the setup request twice",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      mate.wakes.push({ key: "command-1", startedBy: ANA });
      yield* mate.start(() => Effect.void);
      expect(mate.wakes).toHaveLength(1);
      expect(yield* mate.row).toEqual({ user: ANA, source: "server" });
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (record?.source !== "server" && record?.source !== "server:claimed") return record; → if (record?.source !== "server") return record;
it.effect(
  "RH-STANDUPUNCONFIRMED: A stand-up that went out unrecorded and ended before it reached the agent shows as failed, and its asker's Try again sends it once more; breaks: Try again does nothing and disappears",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.sql`CREATE TRIGGER refuse_confirm BEFORE UPDATE OF source ON zerops_stand_ups
        WHEN NEW.source = 'server' BEGIN SELECT RAISE(ABORT, 'disk'); END`;
      yield* mate.claimed(ANA);
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(yield* mate.row).toEqual({ user: ANA, source: "server:claimed" });
          mate.runs.set(COMMAND_WAKE, "refused");
          expect(yield* standUpStep(setup)).toMatchObject({
            state: "failed",
            reason: "send_failed",
          });
          expect(yield* setup.retry(ZeropsUserId.make("ben"))).toBe(false);
          expect(yield* setup.retry(ANA)).toBe(true);
        }),
      );
      expect(mate.wakes.map(({ startedBy }) => startedBy)).toEqual([ANA, ANA]);
      expect(new Set(mate.wakes.map(({ key }) => key)).size).toBe(2);
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (armed._tag === "Failure") return false; → if (armed._tag === "Failure") { yield* fail(resuming.commandId); return true; }
it.effect(
  "RH-STANDUPWAKEUNREAD: A claim whose wake cannot be read is kept as it is until it can; breaks: the setup request goes out twice, or the claim fails while its first wake still runs",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      mate.wakes.push({ key: "command-1", startedBy: ANA });
      mate.facts.wakesRead = false;
      const receipt = yield* mate.start((setup) =>
        Effect.map(setup.finished.pipe(Effect.timeoutOption(0)), Option.isSome),
      );
      expect(receipt).toBe(false);
      expect(mate.wakes).toHaveLength(1);
      expect(yield* mate.row).toEqual({ user: ANA, source: "server:claimed" });
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | return yield* Effect.uninterruptible( → return yield* Effect.interruptible(
it.effect(
  "RH-STANDUPDROPPED: A Try again whose connection closes while it is under way still ends sent or failed; breaks: a claim nobody sends and nobody may try again until a restart",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      yield* mate.sql`UPDATE zerops_stand_ups SET source = 'server:failed'`;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          const reached = yield* Deferred.make<void>();
          const answer = yield* Deferred.make<void>();
          mate.hq.reached = Effect.asVoid(Deferred.succeed(reached, undefined));
          mate.hq.answers = Deferred.await(answer);
          const pressed = yield* Effect.forkChild(setup.retry(ANA));
          yield* Deferred.await(reached);
          const closed = yield* Effect.forkChild(Fiber.interrupt(pressed), {
            startImmediately: true,
          });
          yield* Deferred.succeed(answer, undefined);
          yield* Fiber.join(closed);
        }),
      );
      expect(mate.wakes).toHaveLength(1);
      expect(yield* mate.row).toEqual({ user: ANA, source: "server" });
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (!pressed && requestedBy !== undefined && spokenIn(main)) { → if (pressed && spokenIn(main)) {
it.effect(
  "RH-STANDUPSPOKEN: A claim left unsent by a restart is not sent into a conversation its person has started since, and its asker may still press Try again; breaks: the setup request cuts into their work",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      mate.facts.spoken = true;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(mate.wakes).toHaveLength(0);
          expect(yield* mate.row).toEqual({ user: ANA, source: "server:failed" });
          expect(yield* setup.retry(ANA)).toBe(true);
        }),
      );
      expect(mate.wakes).toHaveLength(1);
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (pressed && main?.archived) { → if (!pressed && main?.archived) {
it.effect(
  "RH-STANDUPRESTORE: Only Try again restores the archived main conversation before sending setup; breaks: a restart reopens the conversation or the retry never starts",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      mate.facts.archived = true;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(mate.facts.archived).toBe(true);
          expect(yield* mate.row).toEqual({ user: ANA, source: "server:failed" });
          for (const signedIn of [false, true]) {
            mate.facts.signedIn = signedIn;
            expect(yield* setup.retry(ANA)).toBe(true);
            expect(mate.facts.archived).toBe(!signedIn);
            expect(mate.wakes.map(({ startedBy }) => startedBy)).toEqual(signedIn ? [ANA] : []);
          }
        }),
      );
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | if (resuming?.userId === NOBODY && requestedBy !== undefined) { → if (resuming?.userId === undefined && requestedBy !== undefined) {
it.effect(
  "RH-STANDUPNAMED: A claim that names nobody records its asker before it is sent, so a failed send is that person's to try again; breaks: a failed setup nobody may start again",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed("");
      mate.facts.agentTaken = false;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(yield* mate.row).toEqual({ user: ANA, source: "server:failed" });
          mate.facts.agentTaken = true;
          expect(yield* setup.retry(ANA)).toBe(true);
        }),
      );
      expect(mate.wakes).toHaveLength(1);
      expect(yield* mate.row).toEqual({ user: ANA, source: "server" });
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | (held.userId === NOBODY ? (yield* reads.mate)?.standupRequestedBy : held.userId) !== → held.userId !==
it.effect(
  "RH-STANDUPUNNAMED: A failed setup recorded without its asker is the one HQ names to try again, and nobody else's; breaks: a Mate updated since has a failed setup nobody may start again",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed("");
      yield* mate.sql`UPDATE zerops_stand_ups SET source = 'server:failed'`;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(yield* setup.retry(ZeropsUserId.make("ben"))).toBe(false);
          expect(yield* setup.retry(ANA)).toBe(true);
        }),
      );
      expect(mate.wakes.map(({ startedBy }) => startedBy)).toEqual([ANA]);
      expect(yield* mate.row).toEqual({ user: ANA, source: "server" });
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | const sent = ran && record.source !== "server:claimed"; → const sent = ran;
it.effect(
  "RH-STANDUPWAITS: A claim whose asker has no agent ready is kept: a restart waits for the sign-in, and a pressed Try again ends failed, to be pressed again; breaks: the setup is dropped as nobody's while its asker is signed out",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      yield* mate.claimed(ANA);
      mate.facts.signedIn = false;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          const { steps } = yield* setup.document;
          expect(steps.find((step) => step.id === "signin")?.state).toBe("waiting");
        }),
      );
      expect(yield* mate.row).toEqual({ user: ANA, source: "server:claimed" });
      yield* mate.sql`UPDATE zerops_stand_ups SET source = 'server:failed'`;
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          expect(yield* setup.retry(ANA)).toBe(true);
          expect(yield* mate.row).toEqual({ user: ANA, source: "server:failed" });
          mate.facts.signedIn = true;
          expect(yield* setup.retry(ANA)).toBe(true);
        }),
      );
      expect(mate.wakes).toHaveLength(1);
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/ZeropsSetup.ts | sendVerdict(userId, standup.callStartedAt, verdict) → sendVerdict(userId, standup.startedAt, verdict)
// witness: apps/server/src/zerops/ZeropsSetup.ts | handOverReadings(standup.callStartedAt, verdict) → handOverReadings(standup.startedAt, verdict)
// witness: apps/server/src/zerops/zeropsSetupSteps.ts | state === "running" ? standup.callStartedAt : → state === "running" ? standup.startedAt :
it.effect(
  "RH-STANDUPCALL: A failure of a later call that goes on with the same stand-up is a failure of its own: it shows as not handed over and its Try again reaches the agent, and while that call runs the setup counts from its start; breaks: the second failure shows as already with the agent and Try again does nothing",
  () =>
    Effect.gen(function* () {
      const mate = yield* makeMate;
      mate.facts.spoken = true;
      const row = { hostname: "app", kind: "pool", state: "failed", cause: "resource refused" };
      const call = (callStartedAt: string, headline = "failed") => ({
        state: headline === "failed" ? "failed" : "running",
        startedAt: "2026-12-28T12:00:00Z",
        callStartedAt,
        endedAt: "2026-12-28T12:30:00Z",
        verdict: { headline, rows: headline === "failed" ? [row] : [] },
      });
      const second = "2026-12-28T12:20:00Z";
      mate.facts.zcp = call("2026-12-28T12:00:00Z");
      yield* mate.start((setup) =>
        Effect.gen(function* () {
          const shown = Effect.map(Stream.runHead(setup.verdictChanges), Option.getOrUndefined);
          expect(yield* setup.retry(ANA)).toBe(true);
          expect(yield* setup.retry(ANA)).toBe(true);
          expect(mate.wakes).toHaveLength(1);
          expect(yield* shown).toMatchObject({ handedOver: { kind: "went" } });
          mate.facts.zcp = call(second);
          expect(yield* shown).toMatchObject({ startedAt: second, handedOver: null });
          expect(yield* setup.retry(ANA)).toBe(true);
          expect(mate.wakes).toHaveLength(2);
          mate.facts.zcp = call(second, "building");
          expect(yield* standUpStep(setup)).toMatchObject({ state: "running", at: second });
        }),
      );
    }).pipe(Effect.provide(database)),
);
