import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  AuthExecOperateScope,
  AuthOrchestrationReadScope,
  CommandId,
  ConversationId,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Headers from "effect/http/Headers";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcMessage from "effect/rpc/RpcMessage";

import { rpcAdmitOf } from "../../RpcUpdateAdmission.ts";
import { rpcScopeAuthorizationLayer } from "../../auth/RpcAuthorization.ts";
import * as ServerSecretStore from "../../auth/ServerSecretStore.ts";
import * as ServerConfig from "../../config.ts";
import { decide } from "../../engine/domain/decide.ts";
import { fold, stampEvents } from "../../engine/domain/evolve.ts";
import { initialState } from "../../engine/domain/state.ts";
import * as ServerEnvironment from "../../environment/ServerEnvironment.ts";
import { SqlitePersistenceMemory } from "../../persistence/Layers/Sqlite.ts";
import * as ZeropsThreadLifecycle from "../../persistence/ZeropsThreadLifecycle.ts";
import * as ProcessRunner from "../../processRunner.ts";
import * as ZeropsCli from "../ZeropsCli.ts";
import { resolveZeropsEnvironment } from "../ZeropsEnvironment.ts";
import * as ZeropsLifecycle from "../ZeropsLifecycle.ts";
import { make as makeMateStatus, ZeropsMateUpdate } from "../ZeropsMateUpdate.ts";
import { runVersionArchiveStop } from "../engineAdapters.ts";
import { registerRunVersionRpc } from "../registerZeropsRpc.ts";
import { parseZcpStatus } from "../zeropsSetupSteps.ts";

const chat = ConversationId.make("chat-1");
const nextChat = ConversationId.make("chat-2");
const person = zeropsSubjectOf(ZeropsUserId.make("person-1"));
const target = {
  repo: "example",
  builtRef: "refs/heads/accepted/7/2",
  builtTree: "2222222222222222222222222222222222222222",
};
const targetArgs = ["--repo", "example", "--ref", target.builtRef, "--commit", target.builtTree];
const start = { ...target, change: 7, version: 2, conversationId: nextChat, request: "press-2" };
const firstRun = {
  id: "run-1",
  person: "person-1",
  change: 7,
  version: 1,
  commit: "1111111111111111111111111111111111111111",
  origin: chat,
  state: "running",
  phase: "start",
  parts: [{ pool: "webpool", alias: "webpool-1", address: "https://webpool.example:4001" }],
};
const secondRun = {
  ...firstRun,
  id: "run-2",
  version: 2,
  commit: target.builtTree,
  origin: nextChat,
};
const checkAnswer = {
  args: ["lease", "run-check", ...targetArgs, "--json"],
  code: 0,
  value: {
    snapshot: { services: [{ name: "web", type: "nodejs", version: "22" }], vaultDigest: "digest" },
    pools: [{ pool: "webpool", capacity: 2, free: 1, holders: [] }],
    lockfileDiffers: false,
  },
};

interface ZcpAnswer {
  readonly args: ReadonlyArray<string>;
  readonly code: number;
  readonly value: unknown;
}

/** zcp's status and lease replies as literals at the process boundary. */
const fixtureCli = (capabilities: ReadonlyArray<string> | undefined, answers: ZcpAnswer[] = []) =>
  ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/fixture" }).pipe(
    Effect.provideService(ProcessRunner.ProcessRunner, {
      run: ({ args }) => {
        const rows = [
          {
            args: ["mate", "status", "--json", "--local"],
            code: 0,
            value: {
              installed: "0.8.0",
              latest: "0.8.0",
              contract: 2,
              updateAvailable: false,
              checkedAt: "2026-11-21T12:00:00Z",
              capabilities,
            },
          },
          ...answers,
        ];
        const answer = rows.find(
          (row) => row.args.length === args.length && row.args.every((arg, i) => args[i] === arg),
        );
        return answer === undefined
          ? Effect.die(new Error(`Unexpected zcp fixture command: ${args.join(" ")}`))
          : Effect.succeed({
              code: ChildProcessSpawner.ExitCode(answer.code),
              stdout: JSON.stringify(answer.value),
              stderr: "",
              timedOut: false,
              stdoutTruncated: false,
              stderrTruncated: false,
              stdoutInvalidUtf8: false,
              stderrInvalidUtf8: false,
            });
      },
    }),
  );

// witness: apps/server/src/zerops/zeropsMateUpdateParse.ts | status?.capabilities?.includes("run-version") === true; → status?.capabilities !== undefined;
it.effect(
  "VR1: The descriptor offers version runs only when zcp lists their capability, and a Mate on an older zcp refuses all three operations before sending a lease command",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-run-version-" });
      const config = yield* ServerConfig.ServerConfig.pipe(
        Effect.provide(ServerConfig.layerTest(process.cwd(), baseDir)),
      );
      const descriptor = ServerEnvironment.ServerEnvironment.pipe(
        Effect.flatMap((server) => server.getDescriptor),
        Effect.provide(
          ServerEnvironment.layer.pipe(
            Layer.provide(ServerSecretStore.layer),
            Layer.provide(
              ServerConfig.layer({
                ...config,
                zerops: resolveZeropsEnvironment({
                  projectId: "fixture-project",
                  apiHost: undefined,
                  publicOrigin: undefined,
                }),
              }),
            ),
          ),
        ),
      );
      const descriptorOf = (status: ZeropsMateUpdate["Service"]) =>
        descriptor.pipe(Effect.provideService(ZeropsMateUpdate, status));

      for (const capabilities of [undefined, ["preview"]]) {
        const cli = yield* fixtureCli(capabilities);
        const status = yield* makeMateStatus({ cli, isZeropsEnvironment: true });
        const result = yield* descriptorOf(status);
        expect(result.capabilities?.runVersion).toBeUndefined();
        const handlers = registerRunVersionRpc(
          cli.runVersion,
          status.runVersionSupported,
          person,
          rpcAdmitOf(undefined),
        );
        for (const call of [
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionCheck](target)),
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionStart](start)),
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionStop]({ run: firstRun.id })),
        ]) {
          expect(yield* Effect.result(call)).toMatchObject({
            _tag: "Failure",
            failure: { _tag: "ZeropsRunVersionError" },
          });
        }
      }

      const cli = yield* fixtureCli(["preview", "run-version"], [checkAnswer]);
      const result = yield* descriptorOf(yield* makeMateStatus({ cli, isZeropsEnvironment: true }));
      expect(result.capabilities?.runVersion).toBe(true);
      expect(yield* cli.runVersion.check(target)).toEqual(checkAnswer.value);
    }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | ...(input.replace === undefined ? [] : ["--replace", input.replace]), → ...(input.replace === undefined ? [] : ["--replace", input.request]),
it.effect(
  "VR2: The Mate keeps zcp's refusal naming the active run, and forwards a replacement with the same accepted tree, person, origin and request that the start named",
  () =>
    Effect.gen(function* () {
      const args = [
        "lease",
        "run",
        ...targetArgs,
        "--change",
        "7",
        "--version",
        "2",
        "--person",
        "person-1",
        "--origin",
        "chat-2",
        "--request",
        "press-2",
      ];
      const refusal = {
        refused: {
          code: "run_exists",
          run: "run-1",
          message: "A version is already running.",
          suggestion: "",
        },
      };
      const cli = yield* fixtureCli(
        ["run-version"],
        [
          { args: [...args, "--json"], code: 3, value: refusal },
          { args: [...args, "--replace", "run-1", "--json"], code: 0, value: secondRun },
          {
            args: [...args, "--replace", "press-2", "--json"],
            code: 3,
            value: refusal,
          },
        ],
      );
      const handlers = registerRunVersionRpc(
        cli.runVersion,
        Effect.succeed(true),
        person,
        rpcAdmitOf(undefined),
      );
      const answer = yield* handlers[WS_METHODS.zeropsRunVersionStart](start);
      expect(answer).toMatchObject({ refused: { code: "run_exists", run: "run-1" } });
      expect(
        yield* handlers[WS_METHODS.zeropsRunVersionStart]({ ...start, replace: "run-1" }),
      ).toEqual(secondRun);
    }),
);

// witness: apps/server/src/zerops/engineAdapters.ts | if (!runs?.some((run) => run.origin === origin)) return "no-run" as const; → if (!runs?.some((run) => run.id === origin)) return "no-run" as const;
it.effect(
  "VR3: Archiving a conversation asks once to stop its own accepted-version run by origin, with no zcp stop for a conversation whose origin the status file does not name",
  () =>
    Effect.gen(function* () {
      const cli = yield* fixtureCli(
        ["run-version"],
        [
          {
            args: ["lease", "run-stop", "--origin", "chat-1", "--json"],
            code: 0,
            value: { ...firstRun, state: "stopped" },
          },
        ],
      );
      const port = runVersionArchiveStop(
        cli.runVersion,
        Effect.sync(() => parseZcpStatus({ version: 1, runs: [firstRun] })?.runs),
      );
      const archive = (conversationId: ConversationId) => ({
        commandId: CommandId.make("archive"),
        conversationId,
        principal: { kind: "engine" } as const,
        command: { _tag: "Archive" } as const,
      });
      const before = initialState(chat);
      const command = archive(chat);
      const archived = decide(before, command, 1);
      expect(archived._tag).toBe("Accept");
      if (archived._tag !== "Accept") return;
      expect(archived.step.effects.map(({ kind }) => kind)).toEqual(["run-version.stop-origin"]);
      const after = fold(before, stampEvents(before.headSeq, command, archived.step.events, 1));
      expect(
        decide(after, { ...command, commandId: CommandId.make("archive-again") }, 2),
      ).toMatchObject({
        _tag: "Accept",
        step: { effects: [] },
      });
      expect(yield* port.stop(chat)).toBe("answered");
      expect(yield* port.stop(nextChat)).toBe("no-run");
    }),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | [WS_METHODS.zeropsRunVersionCheck]: AuthExecOperateScope, → [WS_METHODS.zeropsRunVersionCheck]: AuthOrchestrationReadScope,
it.effect(
  "VR4: A colleague reading along, even a project admin with the same session scopes, is refused all three version run operations before the handler",
  () =>
    Effect.gen(function* () {
      const authorize = yield* RpcScopeAuthorization;
      const cli = yield* fixtureCli(["run-version"], [checkAnswer]);
      const handlers = registerRunVersionRpc(
        cli.runVersion,
        Effect.succeed(true),
        person,
        rpcAdmitOf(undefined),
      );
      const calls = [
        [
          WS_METHODS.zeropsRunVersionCheck,
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionCheck](target)),
        ],
        [
          WS_METHODS.zeropsRunVersionStart,
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionStart](start)),
        ],
        [
          WS_METHODS.zeropsRunVersionStop,
          Effect.asVoid(handlers[WS_METHODS.zeropsRunVersionStop]({ run: firstRun.id })),
        ],
      ] as const;
      for (const [method, effect] of calls) {
        const rpc = WsRpcGroup.requests.get(method)!;
        const result = yield* Effect.exit(
          authorize(Effect.exit(effect).pipe(Effect.andThen(Effect.die("Reached the handler"))), {
            client: new Rpc.ServerClient(0),
            requestId: RpcMessage.RequestId(0),
            remoteParentSpan: undefined,
            // The middleware reads only the tag, as with the server's other authorization cases.
            rpc: rpc as unknown as Rpc.AnyWithProps,
            payload: {},
            headers: Headers.empty,
          }),
        );
        expect(Exit.findErrorOption(result)).toMatchObject({
          _tag: "Some",
          value: { _tag: "EnvironmentAuthorizationError" },
        });
      }
    }).pipe(
      Effect.provide(
        rpcScopeAuthorizationLayer(
          { scopes: [AuthExecOperateScope, AuthOrchestrationReadScope], administers: true },
          Effect.succeed("reads-along"),
        ),
      ),
    ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | return runs === undefined ? latest : { ...latest, runs }; → return runs === undefined ? latest : { ...latest, runs: runs.filter((run) => run.state === "running") };
it.effect(
  "VR5: The Mate copies feed forwards every run zcp lists, including a starting run, and sends an empty list when zcp removes them without changing the working copies",
  () =>
    Effect.gen(function* () {
      const starting = {
        ...secondRun,
        person: "person-2",
        state: "starting",
        phase: "checkout",
        parts: [],
      };
      const status = yield* Ref.make({ version: 1, runs: [firstRun, starting] });
      const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
      const lifecycle = yield* ZeropsLifecycle.make({
        toolEvents: Stream.empty,
        repository,
        readVersionRuns: Ref.get(status).pipe(Effect.map((row) => parseZcpStatus(row)?.runs)),
      });
      const { latest, changes } = yield* lifecycle.subscribeCopies;
      expect(latest.runs).toEqual([firstRun, starting]);
      yield* Ref.set(status, { version: 1, runs: [] });
      yield* lifecycle.ingestCopies(undefined);
      expect(yield* Stream.runHead(changes)).toMatchObject({ _tag: "Some", value: { runs: [] } });
    }).pipe(
      Effect.scoped,
      Effect.provide(ZeropsThreadLifecycle.layer.pipe(Layer.provide(SqlitePersistenceMemory))),
    ),
);
