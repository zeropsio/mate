import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  AntigravitySettings,
  defaultInstanceIdForAgent,
  ProjectId,
  ProviderDriverKind,
  type ServerProvider,
} from "@t3tools/contracts";
import { assert, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import * as Statement from "effect/sql/Statement";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import * as ServerConfig from "../config.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { OrchestrationProjectionSnapshotQueryLive } from "../orchestration/Layers/ProjectionSnapshotQuery.ts";
import * as ProjectionSnapshotQuery from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import {
  ProjectionProjectReadsLive,
  ProjectionProjectRepositoryLive,
} from "../persistence/Layers/ProjectionProjects.ts";
import { layerConfig, SqlitePersistenceMemory } from "../persistence/Layers/Sqlite.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import {
  type ProjectionProject,
  ProjectionProjectRepository,
} from "../persistence/Services/ProjectionProjects.ts";
import * as Transaction from "../persistence/Transaction.ts";
import { RepositoryIdentityResolver } from "../project/RepositoryIdentityResolver.ts";
import { makeAntigravityProvider } from "../provider/Layers/AntigravityProvider.ts";
import { makeManagedServerProvider } from "../provider/makeManagedServerProvider.ts";
import { watchProviderFiles } from "../provider/providerFileWatch.ts";
import * as ServerRuntimeStartup from "../serverRuntimeStartup.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { ServerCommandReadiness } from "../spi/serverCommandReadiness.ts";
import {
  formatZeropsServeOutput,
  resolveHeadlessConnectionHost,
  resolveHeadlessConnectionString,
  resolveListeningPort,
} from "../startupAccess.ts";

/** A project repository that records every row written and holds none. */
const recordingProjects = (written: Ref.Ref<ReadonlyArray<ProjectionProject>>) =>
  ({
    upsert: (row) => Ref.update(written, (rows) => [...rows, row]),
  }) satisfies ProjectionProjectRepository["Service"];

// witness: apps/server/src/serverRuntimeStartup.ts |         if (readinessState === "ready") { →         if (readinessState === "ready" || readinessState === "pending") {
it.effect(
  "BT1: A command that arrives before the server is ready waits, and runs exactly once when readiness is signalled",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const executionCount = yield* Ref.make(0);
        const commandGate = yield* ServerRuntimeStartup.makeCommandGate;

        const queuedCommandFiber = yield* commandGate
          .enqueueCommand(Ref.updateAndGet(executionCount, (count) => count + 1))
          .pipe(Effect.forkScoped);

        yield* Effect.yieldNow;
        assert.equal(yield* Ref.get(executionCount), 0);

        yield* commandGate.signalCommandReady;

        const result = yield* Fiber.join(queuedCommandFiber);
        assert.equal(result, 1);
        assert.equal(yield* Ref.get(executionCount), 1);
      }),
    ),
);

// witness: apps/server/src/serverRuntimeStartup.ts |             Effect.flatMap(() => effect), →             Effect.ignore, Effect.flatMap(() => effect),
it.effect(
  "BT2: When the server fails to start, a command waiting for readiness fails with the startup error and never runs",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const commandGate = yield* ServerRuntimeStartup.makeCommandGate;
        const runs = yield* Ref.make(0);

        const queuedCommandFiber = yield* commandGate
          .enqueueCommand(Ref.update(runs, (count) => count + 1).pipe(Effect.as("should-not-run")))
          .pipe(Effect.forkScoped);
        // The command reaches the queue before the start fails, so it is waiting, not refused at once.
        yield* Effect.yieldNow;

        yield* commandGate.failCommandReady(
          new ServerRuntimeStartup.ServerRuntimeStartupError({
            host: "127.0.0.1",
            port: 3773,
            cause: new Error("test startup failure"),
          }),
        );

        const joined = yield* Effect.result(Fiber.join(queuedCommandFiber));
        assert.equal(
          Result.isFailure(joined) ? joined.failure._tag : undefined,
          "ServerRuntimeStartupError",
        );
        assert.equal(yield* Ref.get(runs), 0);
      }),
    ),
);

// witness: apps/server/src/serverRuntimeStartup.ts |   const projectName = segments[segments.length - 1] ?? "project"; →   const projectName = segments[0] ?? "project";
it.effect(
  "BT3: The welcome names the project after the last segment of the server's working directory",
  () =>
    Effect.gen(function* () {
      const welcome = yield* ServerRuntimeStartup.resolveWelcomeBase.pipe(
        Effect.provideService(ServerConfig.ServerConfig, {
          cwd: "/tmp/startup-project",
        } as never),
      );

      assert.deepStrictEqual(welcome, {
        cwd: "/tmp/startup-project",
        projectName: "startup-project",
      });
    }),
);

// witness: apps/server/src/serverRuntimeStartup.ts |   if (Option.isSome(existingProject)) return { bootstrapProjectId: existingProject.value.id }; →   if (Option.isSome(existingProject) && existingProject.value.deletedAt !== null) return { bootstrapProjectId: existingProject.value.id };
it.effect(
  "BT4: With auto-bootstrap on, the project already at the working directory is kept and no project row is written",
  () => {
    const bootstrapProjectId = ProjectId.make("project-startup-bootstrap");

    return Effect.gen(function* () {
      const written = yield* Ref.make<ReadonlyArray<ProjectionProject>>([]);
      const targets = yield* ServerRuntimeStartup.resolveAutoBootstrapProject.pipe(
        Effect.provideService(ServerConfig.ServerConfig, {
          cwd: "/tmp/startup-project",
          autoBootstrapProjectFromCwd: true,
        } as never),
        Effect.provideService(ProjectionSnapshotQuery.ProjectionSnapshotQuery, {
          getShellSnapshot: () => Effect.die("unused"),
          getActiveProjectByWorkspaceRoot: () =>
            Effect.succeed(
              Option.some({
                id: bootstrapProjectId,
                title: "Startup Project",
                workspaceRoot: "/tmp/startup-project",
                defaultModelSelection: null,
                scripts: [],
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                deletedAt: null,
              }),
            ),
          getProjectShellById: () => Effect.die("unused"),
        }),
        Effect.provideService(ProjectionProjectRepository, recordingProjects(written)),
        Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      );

      assert.deepStrictEqual(targets, { bootstrapProjectId });
      assert.deepStrictEqual(yield* Ref.get(written), []);
    });
  },
);

// witness: apps/server/src/serverRuntimeStartup.ts |   if (!serverConfig.autoBootstrapProjectFromCwd) return {} as const; →   if (serverConfig.autoBootstrapProjectFromCwd) return {} as const;
it.effect(
  "BT5: With auto-bootstrap on, a working directory without a project gets exactly one project row, named after the directory and rooted there, with no model selection, and no thread",
  () =>
    Effect.gen(function* () {
      const written = yield* Ref.make<ReadonlyArray<ProjectionProject>>([]);
      const targets = yield* ServerRuntimeStartup.resolveAutoBootstrapProject.pipe(
        Effect.provideService(ServerConfig.ServerConfig, {
          cwd: "/tmp/startup-project",
          autoBootstrapProjectFromCwd: true,
        } as never),
        Effect.provideService(ProjectionSnapshotQuery.ProjectionSnapshotQuery, {
          getActiveProjectByWorkspaceRoot: () => Effect.succeed(Option.none()),
        } as never),
        Effect.provideService(ProjectionProjectRepository, recordingProjects(written)),
        Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      );

      assert.equal(typeof targets.bootstrapProjectId, "string");
      assert.notProperty(targets, "bootstrapThreadId");
      const rows = yield* Ref.get(written);
      assert.equal(rows.length, 1);
      const row = rows[0]!;
      assert.equal(row.projectId, targets.bootstrapProjectId);
      assert.equal(row.title, "startup-project");
      assert.equal(row.workspaceRoot, "/tmp/startup-project");
      assert.equal(row.defaultModelSelection, null);
      assert.equal(row.deletedAt, null);
    }),
);

// witness: apps/server/src/orchestration/Layers/ProjectionSnapshotQuery.ts |           const wanted = normalizeProjectPathForComparison(workspaceRoot); →           const wanted = workspaceRoot;
it.effect(
  "BT-NORMALROOT: With auto-bootstrap on, a working directory spelled with a trailing separator finds the project already rooted there, and no second project row is written",
  () =>
    Effect.gen(function* () {
      const boot = (cwd: string) =>
        ServerRuntimeStartup.resolveAutoBootstrapProject.pipe(
          Effect.provideService(ServerConfig.ServerConfig, {
            cwd,
            autoBootstrapProjectFromCwd: true,
          } as never),
        );
      const first = yield* boot("/tmp/startup-project");
      const second = yield* boot("/tmp/startup-project/");
      assert.equal(second.bootstrapProjectId, first.bootstrapProjectId);
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* sql`SELECT project_id FROM projection_projects`;
      assert.equal(rows.length, 1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          OrchestrationProjectionSnapshotQueryLive,
          ProjectionProjectRepositoryLive,
        ).pipe(
          Layer.provide(Layer.merge(ProjectionProjectReadsLive, Transaction.layer)),
          Layer.provide(
            Layer.succeed(RepositoryIdentityResolver, {
              resolve: () => Effect.succeed(null),
            } as never),
          ),
          Layer.provideMerge(SqlitePersistenceMemory),
          Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
);

// witness: apps/server/src/persistence/Transaction.ts | (sql) => Transaction.of({ run: sql.withTransaction }) → (_sql) => Transaction.of({ run: (effect) => effect })
it.effect(
  "BT-SHELLSNAPSHOT: The shell never advances its cursor past a project that committed while the snapshot was being read",
  () =>
    Effect.gen(function* () {
      const writer = yield* SqlClient.SqlClient;
      const { dbPath } = yield* ServerConfig.ServerConfig;
      const at = "2026-01-01T00:00:00.000Z";
      const commit = writer.withTransaction(
        Effect.gen(function* () {
          yield* writer`
          INSERT INTO projection_projects (project_id, title, workspace_root, scripts_json,
            created_at, updated_at) VALUES ('orders', 'Orders', '/orders', '[]', ${at}, ${at})
        `;
          yield* writer`
          INSERT INTO projection_state (projector, last_applied_sequence, updated_at) VALUES
            ('projection.projects', 1, ${at}), ('projection.threads', 1, ${at}),
            ('projection.thread-messages', 1, ${at}), ('projection.thread-proposed-plans', 1, ${at}),
            ('projection.thread-activities', 1, ${at}), ('projection.thread-sessions', 1, ${at})
        `;
        }),
      );
      const beforePositions: Statement.Transformer = (query) =>
        query.compile()[0].includes("FROM projection_state")
          ? Effect.as(Effect.orDie(commit), query)
          : Effect.succeed(query);
      // A read-only connection takes a snapshot without reserving the writer's lock.
      const reader = OrchestrationProjectionSnapshotQueryLive.pipe(
        Layer.provide(Layer.merge(ProjectionProjectReadsLive, Transaction.layer)),
        Layer.provide(NodeSqliteClient.layer({ filename: dbPath, readonly: true })),
        Layer.provide(
          Layer.succeed(RepositoryIdentityResolver, { resolve: () => Effect.succeed(null) }),
        ),
      );
      yield* Effect.gen(function* () {
        const query = yield* ProjectionSnapshotQuery.ProjectionSnapshotQuery;
        const during = yield* query
          .getShellSnapshot()
          .pipe(Effect.provideService(Statement.CurrentTransformer, beforePositions));
        expect(during).toMatchObject({ projects: [], snapshotSequence: 0 });
        expect(yield* query.getShellSnapshot()).toMatchObject({
          projects: [{ id: "orders" }],
          snapshotSequence: 1,
        });
      }).pipe(Effect.provide(reader));
    }).pipe(
      Effect.provide(
        layerConfig.pipe(
          Layer.provideMerge(ServerConfig.layerTest("/orders", { prefix: "shell-snapshot-" })),
          Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
);

// witness: apps/server/src/serverRuntimeStartup.ts |       yield* open.pipe(Scope.provide(input.reactorScope)); →       void open;
it.effect("BT6: At startup the Mate engine boots and its opening runs in the reactor scope", () =>
  Effect.gen(function* () {
    const started: Array<string> = [];
    const scope = yield* Scope.make();
    yield* ServerRuntimeStartup.startConversationRoots({
      engine: {
        ...inertMateEngine,
        boot: () => Effect.succeed(Effect.sync(() => void started.push("engine"))),
      },
      reactorScope: scope,
    });
    yield* Scope.close(scope, Exit.void);
    assert.deepStrictEqual(started, ["engine"]);
  }),
);

// witness: apps/server/src/startupAccess.ts | host.includes(":") && !host.startsWith("[") ? `[${host}]` : host; → host.includes(":") && host.startsWith("[") ? `[${host}]` : host;
it("BT7: The announced address is `localhost` when no host is set, keeps an explicit host with an IPv6 address in brackets, and turns a wildcard host into the machine's external IPv4 address", () => {
  expect(resolveHeadlessConnectionHost(undefined)).toBe("localhost");
  expect(resolveHeadlessConnectionString(undefined, 3773)).toBe("http://localhost:3773");
  expect(resolveHeadlessConnectionString("127.0.0.1", 3773)).toBe("http://127.0.0.1:3773");
  expect(resolveHeadlessConnectionString("::1", 3773)).toBe("http://[::1]:3773");
  expect(
    resolveHeadlessConnectionString("0.0.0.0", 3773, {
      en0: [
        {
          address: "192.168.1.42",
          netmask: "255.255.255.0",
          family: "IPv4",
          mac: "00:00:00:00:00:00",
          internal: false,
          cidr: "192.168.1.42/24",
        },
      ],
      lo0: [
        {
          address: "127.0.0.1",
          netmask: "255.0.0.0",
          family: "IPv4",
          mac: "00:00:00:00:00:00",
          internal: true,
          cidr: "127.0.0.1/8",
        },
      ],
    }),
  ).toBe("http://192.168.1.42:3773");
});

// witness: apps/server/src/startupAccess.ts |     typeof address.port === "number" →     typeof address.port === "string"
it("BT8: The announced port is the port the server actually bound, the configured one only when no bound port is known", () => {
  expect(resolveListeningPort({ port: 4123 }, 3773)).toBe(4123);
  expect(resolveListeningPort("pipe", 3773)).toBe(3773);
  expect(resolveListeningPort(null, 3773)).toBe(3773);
});

// witness: apps/server/src/startupAccess.ts |   hqOrigin = DEFAULT_HQ_ORIGIN, →   hqOrigin = "https://app.zerops.io",
it("BT9: A Zerops container announces its address and the HQ it is opened through, by default `https://mate-hq.zerops.io`, and never a token, a pairing link or a QR code", () => {
  const output = formatZeropsServeOutput("http://127.0.0.1:3773");

  expect(output).toContain("http://127.0.0.1:3773");
  expect(output).toContain("Open this Mate through HQ at https://mate-hq.zerops.io");
  expect(output).not.toContain("Token:");
  expect(output).not.toContain("/pair");
  expect(output).not.toContain("#token=");
  assert.isFalse(output.includes("█"));
  expect(formatZeropsServeOutput("http://127.0.0.1:3773", "https://hq.example.test")).toContain(
    "Open this Mate through HQ at https://hq.example.test",
  );
});

const antigravitySettings = Schema.decodeSync(AntigravitySettings)({ enabled: true });

const antigravityAnswer: ServerProvider = {
  instanceId: defaultInstanceIdForAgent("antigravity"),
  driver: ProviderDriverKind.make("antigravity"),
  enabled: true,
  installed: true,
  version: "1.5.12",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-11T00:00:00Z",
  models: [{ slug: "gemini-4-neon", name: "Gemini Neon", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
};

const claudeAnswer: ServerProvider = {
  instanceId: defaultInstanceIdForAgent("claude-code"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: "2.1.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-11T00:00:00Z",
  models: [
    { slug: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", isCustom: false, capabilities: null },
  ],
  slashCommands: [],
  skills: [],
};

// witness: apps/server/src/provider/makeManagedServerProvider.ts |   yield* backgroundPolicy.startupSettled.pipe( →   yield* Effect.void.pipe(
it.effect(
  "BT10: An agent's first probe waits until the server accepts commands, then answers. Breaks: on a one-core Mate the agents' CLIs started during a restart's boot take its CPU, and the person waits on a restarting Mate twice as long",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const readiness = yield* ServerCommandReadiness;
        const provider = yield* makeManagedServerProvider({
          resolveMaintenance: () => Effect.die("not read"),
          getSettings: Effect.succeed({}),
          streamSettings: Stream.never,
          haveSettingsChanged: () => false,
          initialSnapshot: () => Effect.succeed({ ...claudeAnswer, status: "warning" }),
          checkProvider: Effect.succeed(claudeAnswer),
        });
        for (let turn = 0; turn < 50; turn++) yield* Effect.yieldNow;
        assert.equal(yield* provider.probe, "pending");

        yield* readiness.complete;
        const answered = yield* provider.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        assert.deepStrictEqual(answered, Option.some("answered"));
        assert.equal((yield* provider.getSnapshot).status, "ready");
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(
            Layer.provideMerge(
              Layer.merge(ServerCommandReadiness.layer, ServerSettingsService.layerTest()),
            ),
          ),
        ),
      ),
    ),
);

// witness: apps/server/src/provider/providerFileWatch.ts |             (signedIn && input.signsInWithoutFiles !== true && signIn.includes("absent")) || →             (signedIn && signIn.includes("absent")) ||
it.effect(
  "BT-KEYED: A restart reads no change for an agent signed in by a key in its config, whose sign-in file never existed. Breaks: every restart runs OpenCode and its server again, seconds of a one-core Mate's CPU after the person's first page",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fileSystem.makeTempDirectoryScoped();
        yield* fileSystem.writeFileString(path.join(home, "agent"), "{}");
        yield* fileSystem.utimes(path.join(home, "agent"), 1_000, 1_000);
        const watch = (signsInWithoutFiles: boolean) =>
          watchProviderFiles({
            binaryPath: path.join(home, "agent"),
            environment: {},
            credentialFiles: () => [path.join(home, "auth.json")],
            signsInWithoutFiles,
          });

        assert.equal(yield* (yield* watch(true)).changedSince(2_000_000, true), false);
        // A file-signed agent whose file is gone signed out.
        assert.equal(yield* (yield* watch(false)).changedSince(2_000_000, true), true);
      }).pipe(Effect.provide(NodeServices.layer)),
    ),
);

// witness: apps/server/src/provider/makeManagedServerProvider.ts |       !(yield* input.files.changedSince( →       (yield* input.files.changedSince(
it.effect(
  "BT-KEPT: A restart serves an agent's kept answer when none of its files changed since it was checked, though their directory did, and does not run the agent's CLI. Breaks: every restart of a one-core Mate runs each agent's CLI again, seconds of CPU taken from the person's first page",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fileSystem.makeTempDirectoryScoped();
        // Both files predate the check; the directory holding them was written after it.
        for (const name of ["auth.json", "agent"]) {
          yield* fileSystem.writeFileString(path.join(home, name), "{}");
          yield* fileSystem.utimes(path.join(home, name), 1_000, 1_000);
        }
        const files = yield* watchProviderFiles({
          binaryPath: path.join(home, "agent"),
          environment: {},
          credentialFiles: () => [path.join(home, "auth.json")],
        });
        const readiness = yield* ServerCommandReadiness;
        const provider = yield* makeManagedServerProvider({
          resolveMaintenance: () => Effect.die("not read"),
          getSettings: Effect.succeed({}),
          streamSettings: Stream.never,
          haveSettingsChanged: () => false,
          initialSnapshot: () =>
            Effect.succeed({ ...claudeAnswer, installed: false, status: "warning" }),
          checkProvider: Effect.succeed({ ...claudeAnswer, version: "2.2.0" }),
          files,
        });
        // Checked after the files were written.
        yield* (
          provider.keep?.({ ...claudeAnswer, checkedAt: "1970-01-01T00:33:20.000Z" }) ??
          Effect.die("no kept answer offered")
        );

        yield* readiness.complete;
        const answered = yield* provider.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        assert.deepStrictEqual(answered, Option.some("answered"));
        assert.equal((yield* provider.getSnapshot).version, "2.1.0");
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                ServerCommandReadiness.layer,
                ServerSettingsService.layerTest(),
                NodeServices.layer,
              ),
            ),
          ),
        ),
      ),
    ),
);

// witness: apps/server/src/provider/Layers/AntigravityProvider.ts |     ...(options.files === undefined ? {} : { files: options.files }), →     ...{},
it.effect(
  "BT-AGY: A restart serves Antigravity's kept answer when agy and its token file are unchanged since it was checked, and runs no agy. Breaks: every restart of a Mate runs agy --version and agy models, two seconds of a one-core Mate's CPU while the person's first page waits",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fileSystem.makeTempDirectoryScoped();
        for (const name of ["antigravity-oauth-token", "agy"]) {
          yield* fileSystem.writeFileString(path.join(home, name), "{}");
          yield* fileSystem.utimes(path.join(home, name), 1_000, 1_000);
        }
        const files = yield* watchProviderFiles({
          binaryPath: path.join(home, "agy"),
          environment: {},
          credentialFiles: () => [path.join(home, "antigravity-oauth-token")],
        });
        const probes = yield* Ref.make(0);
        const readiness = yield* ServerCommandReadiness;
        const antigravity = yield* makeAntigravityProvider(antigravitySettings, {
          stampIdentity: (draft) => Effect.succeed({ ...antigravityAnswer, ...draft }),
          probe: Ref.update(probes, (count) => count + 1).pipe(
            Effect.as({ _tag: "Installed", version: "2.0.0", auth: "authenticated" } as const),
          ),
          fetchCatalog: Effect.void,
          files,
        });
        // Checked after the files were written.
        yield* (
          antigravity.snapshot.keep?.({
            ...antigravityAnswer,
            checkedAt: "1970-01-01T00:33:20.000Z",
          }) ?? Effect.die("no kept answer offered")
        );

        yield* readiness.complete;
        const answered = yield* antigravity.snapshot.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        assert.deepStrictEqual(answered, Option.some("answered"));
        assert.equal(yield* Ref.get(probes), 0);
        assert.equal((yield* antigravity.snapshot.getSnapshot).version, "1.5.12");
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                ServerCommandReadiness.layer,
                ServerSettingsService.layerTest(),
                NodeServices.layer,
              ),
            ),
          ),
        ),
      ),
    ),
);

// witness: apps/server/src/provider/makeManagedServerProvider.ts | ((kept.status === "ready" && kept.models.length > 0) || → (kept.status === "ready" ||
it.effect(
  "BT-KEPTNOMODELS: A restart asks Antigravity again, and reads its models, when its kept answer is signed in but lists no models, though agy and its token file are unchanged; breaks: an Antigravity whose model list once failed to load keeps an empty model picker through every restart until someone presses Check again",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fileSystem.makeTempDirectoryScoped();
        for (const name of ["antigravity-oauth-token", "agy"]) {
          yield* fileSystem.writeFileString(path.join(home, name), "{}");
          yield* fileSystem.utimes(path.join(home, name), 1_000, 1_000);
        }
        const files = yield* watchProviderFiles({
          binaryPath: path.join(home, "agy"),
          environment: {},
          credentialFiles: () => [path.join(home, "antigravity-oauth-token")],
        });
        const probes = yield* Ref.make(0);
        const catalogReads = yield* Ref.make(0);
        const readiness = yield* ServerCommandReadiness;
        const antigravity = yield* makeAntigravityProvider(antigravitySettings, {
          stampIdentity: (draft) => Effect.succeed({ ...antigravityAnswer, ...draft }),
          probe: Ref.update(probes, (count) => count + 1).pipe(
            Effect.as({ _tag: "Installed", version: "2.0.0", auth: "authenticated" } as const),
          ),
          fetchCatalog: Ref.update(catalogReads, (count) => count + 1),
          files,
        });
        // Checked after the files were written.
        yield* (
          antigravity.snapshot.keep?.({
            ...antigravityAnswer,
            models: [],
            checkedAt: "1970-01-01T00:33:20.000Z",
          }) ?? Effect.die("no kept answer offered")
        );

        yield* readiness.complete;
        const answered = yield* antigravity.snapshot.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        assert.deepStrictEqual(answered, Option.some("answered"));
        assert.deepStrictEqual([yield* Ref.get(probes), yield* Ref.get(catalogReads)], [1, 1]);
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                ServerCommandReadiness.layer,
                ServerSettingsService.layerTest(),
                NodeServices.layer,
              ),
            ),
          ),
        ),
      ),
    ),
);
