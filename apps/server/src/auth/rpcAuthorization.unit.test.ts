import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  AuthSessionId,
  AuthExecOperateScope,
  AuthOrchestrationReadScope,
  AuthReviewWriteScope,
  AuthTerminalOperateScope,
  AuthZeropsClientScopes,
  ORCHESTRATION_WS_METHODS,
  EnvironmentAuthorizationError,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
  zeropsSubjectOf,
  ZeropsUserId,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as Schema from "effect/Schema";
import * as Headers from "effect/http/Headers";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcMessage from "effect/rpc/RpcMessage";
import * as TestClock from "effect/testing/TestClock";

import { terminalsEndWithOperator } from "../terminal/terminalsEndWithOperator.ts";
import * as Connections from "../zerops/ZeropsConnections.ts";
import { actingIn, type MateActing } from "../zerops/ZeropsHqLink.ts";
import * as Tickets from "../zerops/ZeropsTicketDoor.ts";
import {
  rpcAccessOf,
  rpcCallerOperateLost,
  rpcCallerReach,
  rpcScopeAuthorizationLayer,
  zeropsSessionScopes,
} from "./RpcAuthorization.ts";

const metadata = (rpc: NonNullable<ReturnType<typeof WsRpcGroup.requests.get>>) => ({
  client: new Rpc.ServerClient(0),
  requestId: RpcMessage.RequestId(0),
  remoteParentSpan: undefined,
  // The middleware reads only the tag and schema. The RPC server casts the group to this shape too.
  rpc: rpc as unknown as Rpc.AnyWithProps,
  payload: {},
  headers: Headers.empty,
});

const refusal = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) return undefined;
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause));
  return Schema.is(EnvironmentAuthorizationError)(error) ? error._tag : undefined;
};

/**
 * Each call through authorization on one connection returns the handler result or a typed refusal.
 */
const verdicts = (
  methods: ReadonlyArray<string>,
  access: Parameters<typeof rpcScopeAuthorizationLayer>[0],
  acting: MateActing,
) =>
  Effect.gen(function* () {
    const authorize = yield* RpcScopeAuthorization;
    const ran = new Set<string>();
    const verdict: Record<string, string> = {};
    for (const method of methods) {
      const rpc = WsRpcGroup.requests.get(method);
      // A method outside the group gets no verdict, which the expected record shows.
      if (rpc === undefined) continue;
      const handler = Effect.suspend(() => {
        ran.add(method);
        return Effect.die("handled");
      });
      const exit = yield* Effect.exit(Effect.scoped(authorize(handler, metadata(rpc))));
      verdict[method] = ran.has(method) ? "ran" : (refusal(exit) ?? "missing typed refusal");
    }
    return verdict;
  }).pipe(Effect.provide(rpcScopeAuthorizationLayer(access, Effect.succeed(acting))));

const each = (methods: ReadonlyArray<string>, verdict: string) =>
  Object.fromEntries(methods.map((method) => [method, verdict]));
const REFUSED = "EnvironmentAuthorizationError";

/** A Mate's connections where HQ answers each ticket's redeem with the admission `answers` names. */
const registry = (answers: Record<string, Tickets.TicketAdmission>) =>
  Connections.make.pipe(
    Effect.provideService(
      Tickets.ZeropsTicketDoor,
      Tickets.ZeropsTicketDoor.of({
        refreshKeys: Effect.forkDetach(Effect.void),
        proofHolds: () => Effect.succeed(false),
        listen: Effect.succeed("answers"),
        silent: Effect.succeed(false),
        answered: Effect.void,
        redeem: (ticket) => {
          const admission = answers[ticket];
          return Effect.succeed(
            admission === undefined
              ? { kind: "refused" }
              : {
                  kind: "admitted",
                  userId: ZeropsUserId.make("project-reader"),
                  sessionId: "hq-session",
                  admission,
                  grantSeconds: 900,
                  sessionSeconds: undefined,
                  askedAtMs: 0,
                },
          );
        },
      }),
    ),
    Effect.provide(NodeCrypto.layer),
  );

/** Opens a connection on one ticket and answers its RPC access. */
const admitted = (connections: Connections.ZeropsConnections["Service"], ticket: string) =>
  Effect.gen(function* () {
    const opened = yield* connections.admit({ ticket }, Effect.void);
    if (opened.kind !== "admitted") throw new Error(`${ticket} opened no connection`);
    return { connection: opened.connection };
  });

// witness: apps/server/src/auth/RpcAuthorization.ts | admission.entry === "operates" && actingNow === "acts" ? "operates" : "reads"; → actingNow === "acts" ? "operates" : "reads";
it.effect(
  "AU22: A connection's RPC is admitted by its door from its ticket's role and the conversation's standing: Zerops' Read-only view from Read-only, the project's reads from Basic user, the conversation's and the Mate's own verbs and its terminal only to whom HQ lets operate while they act; breaks: a Read-only colleague reads the project's files, a Basic-user colleague is refused them, or a colleague sends in the owner's conversation or types in the owner's terminal",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        "read-only": { entry: "watches", role: "READ_ONLY" },
        "basic-user": { entry: "watches", role: "BASIC_USER" },
        operator: { entry: "operates", role: "BASIC_USER" },
      });
      const readOnly = yield* admitted(connections, "read-only");
      const basicUser = yield* admitted(connections, "basic-user");
      const operator = yield* admitted(connections, "operator");
      const read = WS_METHODS.subscribeEngineConversation;
      const work = [WS_METHODS.projectsReadFile, WS_METHODS.serverGetProcessDiagnostics];
      const administer = WS_METHODS.zeropsMateUpdate;
      const operate = [WS_METHODS.engineSend, WS_METHODS.terminalOpen, WS_METHODS.terminalWrite];
      const methods = [read, ...work, administer, ...operate];

      expect(yield* verdicts(methods, readOnly, "acts")).toEqual({
        [read]: "ran",
        ...each(work, REFUSED),
        [administer]: REFUSED,
        ...each(operate, REFUSED),
      });
      expect(yield* verdicts(methods, basicUser, "acts")).toEqual({
        ...each([read, ...work, administer], "ran"),
        ...each(operate, REFUSED),
      });
      expect(yield* verdicts(methods, operator, "acts")).toEqual(each(methods, "ran"));
      for (const acting of ["reads-along", "key_too_wide"] as const)
        expect(yield* verdicts(methods, operator, acting)).toEqual({
          ...each([read, ...work, administer], "ran"),
          ...each(operate, REFUSED),
        });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | [WS_METHODS.designsWrite]: { scope: AuthOrchestrationOperateScope, door: "operate" }, → [WS_METHODS.designsWrite]: { scope: AuthOrchestrationReadScope, door: "work" },
it.effect(
  "AU-DESIGNLOOK: A colleague who reads a Mate's work looks at its designs, their history and past states, and every write to them is refused unless they operate it; breaks: a colleague's press changes the owner's design, or a colleague cannot open it at all",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        colleague: { entry: "watches", role: "BASIC_USER" },
        operator: { entry: "operates", role: "BASIC_USER" },
      });
      const colleague = yield* admitted(connections, "colleague");
      const operator = yield* admitted(connections, "operator");
      const look = [
        WS_METHODS.subscribeDesigns,
        WS_METHODS.subscribeDesignList,
        WS_METHODS.subscribeDesign,
        WS_METHODS.designsHistory,
        WS_METHODS.designsPast,
      ];
      const write = [
        WS_METHODS.designsWrite,
        WS_METHODS.designsPutAsset,
        WS_METHODS.designsMove,
        WS_METHODS.designsBringBack,
        WS_METHODS.designsTakePicture,
        WS_METHODS.designsMerge,
      ];
      expect(yield* verdicts([...look, ...write], colleague, "acts")).toEqual({
        ...each(look, "ran"),
        ...each(write, REFUSED),
      });
      expect(yield* verdicts([...look, ...write], operator, "acts")).toEqual(
        each([...look, ...write], "ran"),
      );
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | connection.admission = answer.admission; → connection.admission = connection.admission;
it.effect(
  "AU20: An explicit extension replaces admission and ends each open stream whose door the new admission shuts, the operate door's when operation ends and the container's when the role drops to Read only",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        opener: { entry: "operates", role: "ADMIN" },
        watch: { entry: "watches", role: "ADMIN" },
        "read-only": { entry: "watches", role: "READ_ONLY" },
        operator: { entry: "operates", role: "BASIC_USER" },
      });
      const { connectionId, ticket } = (yield* admitted(connections, "opener")).connection;
      const access = Effect.map(connections.current(ticket), (current) => ({
        connection: Option.getOrUndefined(current),
      }));
      // A stream the connection holds open until authorization ends it.
      const held = (method: string) =>
        Effect.gen(function* () {
          const rpc = WsRpcGroup.requests.get(method);
          if (rpc === undefined) throw new Error(`${method} is missing`);
          const started = yield* Deferred.make<void>();
          const stream = yield* Effect.gen(function* () {
            const authorize = yield* RpcScopeAuthorization;
            const body = Effect.andThen(Deferred.succeed(started, undefined), Effect.never);
            return yield* Effect.exit(authorize(body, metadata(rpc)));
          }).pipe(
            Effect.provide(rpcScopeAuthorizationLayer(access, Effect.succeed("acts"))),
            Effect.forkChild,
          );
          yield* Deferred.await(started);
          return stream;
        });
      const computer = yield* held(WS_METHODS.subscribeZeropsComputers);
      const terminal = yield* held(WS_METHODS.subscribeTerminalEvents);
      const designs = yield* held(WS_METHODS.subscribeDesigns);
      expect((yield* connections.extend(connectionId, "watch")).kind).toBe("extended");
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
        role: "ADMIN",
      });
      expect(refusal(yield* Fiber.join(computer))).toBe(REFUSED);
      expect(refusal(yield* Fiber.join(terminal))).toBe(REFUSED);
      expect(designs.pollUnsafe()).toBeUndefined();

      expect((yield* connections.extend(connectionId, "read-only")).kind).toBe("extended");
      expect(refusal(yield* Fiber.join(designs))).toBe(REFUSED);
      expect((yield* connections.extend(connectionId, "operator")).kind).toBe("extended");
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "operates",
        role: "BASIC_USER",
      });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | if (!Object.hasOwn(RPC_ACCESS, method)) { → if (!(method in RPC_ACCESS)) {
it.effect(
  "AU15: Every RPC of the server's group declares exactly one scope, checked before its handler runs, and an RPC name without one is refused",
  () =>
    Effect.gen(function* () {
      const unscoped = (methods: Iterable<string>) =>
        [...methods].filter((method) => {
          try {
            rpcAccessOf(method);
            return false;
          } catch {
            return true;
          }
        });
      expect(unscoped(WsRpcGroup.requests.keys())).toEqual([]);
      const strangers = ["server.notRegistered", "toString", "constructor", "hasOwnProperty"];
      expect(unscoped(strangers)).toEqual(strangers);

      const reads = [WS_METHODS.serverProbe, WS_METHODS.subscribeEngineConversation];
      const operates = [WS_METHODS.engineSend, WS_METHODS.terminalWrite, WS_METHODS.vcsPull];
      expect(
        yield* verdicts([...reads, ...operates], { scopes: [AuthOrchestrationReadScope] }, "acts"),
      ).toEqual({ ...each(reads, "ran"), ...each(operates, REFUSED) });
    }),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | [ORCHESTRATION_WS_METHODS.getWorkflowScript]: { scope: AuthOrchestrationReadScope, door: "work" }, → [ORCHESTRATION_WS_METHODS.getWorkflowScript]: { scope: AuthOrchestrationReadScope, door: "read" },
it.effect(
  "AU-SCRIPT: A workflow's script is a file of the container, so a Read-only connection is refused it and a Basic-user one reads it; breaks: a Read-only colleague reads any script of the container's Claude projects",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        "read-only": { entry: "watches", role: "READ_ONLY" },
        "basic-user": { entry: "watches", role: "BASIC_USER" },
      });
      const script = [ORCHESTRATION_WS_METHODS.getWorkflowScript];
      expect(yield* verdicts(script, yield* admitted(connections, "read-only"), "acts")).toEqual(
        each(script, REFUSED),
      );
      expect(yield* verdicts(script, yield* admitted(connections, "basic-user"), "acts")).toEqual(
        each(script, "ran"),
      );
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | ? Effect.raceFirst(lost, actingLeft(acting, actingChanges, door, requiredScope)) → ? lost
it.effect(
  "AU-HANDOVER: An operating connection's open operate-door streams, the Mac's and the terminal's, end once HQ names another owner while its ticket still stands, and its container streams stay open; breaks: a former owner keeps receiving the Mac stream or the terminal after the hand-over",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({ operator: { entry: "operates", role: "BASIC_USER" } });
      const opened = yield* admitted(connections, "operator");
      const acting = yield* Ref.make<MateActing>("acts");
      // As HQ's link and the owner fire: once each time who acts may have moved.
      const moved = yield* PubSub.unbounded<void>();
      const held = (method: string) =>
        Effect.gen(function* () {
          const rpc = WsRpcGroup.requests.get(method);
          if (rpc === undefined) throw new Error(`${method} is missing`);
          const started = yield* Deferred.make<void>();
          const stream = yield* Effect.gen(function* () {
            const authorize = yield* RpcScopeAuthorization;
            const body = Effect.andThen(Deferred.succeed(started, undefined), Effect.never);
            return yield* Effect.exit(authorize(body, metadata(rpc)));
          }).pipe(
            Effect.provide(
              rpcScopeAuthorizationLayer(opened, Ref.get(acting), Stream.fromPubSub(moved)),
            ),
            Effect.forkChild,
          );
          yield* Deferred.await(started);
          return stream;
        });
      const computer = yield* held(WS_METHODS.subscribeZeropsComputers);
      const terminal = yield* held(WS_METHODS.subscribeTerminalEvents);
      const designs = yield* held(WS_METHODS.subscribeDesigns);
      const lost = yield* Effect.forkChild(
        rpcCallerOperateLost(opened, Ref.get(acting), Stream.fromPubSub(moved)),
      );
      yield* TestClock.adjust("1 second");
      // A change that leaves the owner acting keeps the stream.
      yield* PubSub.publish(moved, undefined);
      yield* TestClock.adjust("1 second");
      expect(computer.pollUnsafe()).toBeUndefined();
      expect(lost.pollUnsafe()).toBeUndefined();

      yield* Ref.set(acting, "reads-along");
      yield* PubSub.publish(moved, undefined);
      for (const stream of [computer, terminal])
        expect(
          yield* Effect.raceFirst(
            Effect.map(Fiber.join(stream), refusal),
            Effect.as(TestClock.adjust(Duration.minutes(1)), "still open"),
          ),
        ).toBe(REFUSED);
      expect(designs.pollUnsafe()).toBeUndefined();
      expect(lost.pollUnsafe()).toBeDefined();
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/terminal/terminalsEndWithOperator.ts | Stream.filter((actingNow) => actingNow === "reads-along"), → Stream.filter(() => false),
it.effect(
  "AU-TERMINAL-HANDOVER: The terminals a connection opened end once HQ names another owner, or a later ticket only lets its person watch, and stay through a change that leaves the Mate theirs, a refused key among them; breaks: what a former owner started keeps running in the new owner's Mate, or a refused key stops the owner's own programs",
  () =>
    Effect.gen(function* () {
      const run = Effect.fnUntraced(function* () {
        const acting = yield* Ref.make<MateActing>("acts");
        const moved = yield* PubSub.unbounded<void>();
        const entry = yield* SubscriptionRef.make<"operates" | "watches">("operates");
        const closed: Array<string> = [];
        yield* terminalsEndWithOperator({
          connection: {
            admissionLost: (admits) =>
              SubscriptionRef.changes(entry).pipe(
                Stream.filter((now) => !admits({ entry: now, role: "BASIC_USER" })),
                Stream.runHead,
                Effect.asVoid,
              ),
          },
          openedBy: AuthSessionId.make("former-owner"),
          acting: Ref.get(acting),
          actingChanges: Stream.fromPubSub(moved),
          terminals: {
            closeOpenedBy: (by) => Effect.sync(() => closed.push(by)),
          },
        }).pipe(Effect.forkScoped);
        yield* TestClock.adjust("1 second");
        const now = (standing: MateActing) =>
          Ref.set(acting, standing).pipe(
            Effect.andThen(PubSub.publish(moved, undefined)),
            Effect.andThen(TestClock.adjust("1 second")),
          );
        const ticket = (next: "operates" | "watches") =>
          Effect.andThen(SubscriptionRef.set(entry, next), TestClock.adjust("1 second"));
        return { closed, now, ticket };
      });
      const handed = yield* run();
      yield* handed.now("acts");
      yield* handed.now("key_too_wide");
      expect(handed.closed).toEqual([]);
      yield* handed.now("reads-along");
      expect(handed.closed).toEqual(["former-owner"]);

      const demoted = yield* run();
      yield* demoted.ticket("watches");
      expect(demoted.closed).toEqual(["former-owner"]);
      // Given the Mate again on the same socket, and taken again.
      yield* demoted.ticket("operates");
      expect(demoted.closed).toHaveLength(1);
      yield* demoted.ticket("watches");
      expect(demoted.closed).toHaveLength(2);
    }).pipe(Effect.scoped),
);

/**
 * The doors each caller of a Mate reaches, as Zerops and HQ grant them (mate-hq spec/sign-in.md,
 * "Read only"): the ticket's role decides the project, its entry and who acts decide the
 * conversation, and no ticket reaches nothing.
 */
const CALLER_DOORS = {
  owner: ["read", "work", "administer", "operate"],
  admin: ["read", "work", "administer"],
  developer: ["read", "work", "administer"],
  "read-only": ["read"],
  "handed-over owner": ["read", "work", "administer"],
  "no ticket": [],
} as const;
type Caller = keyof typeof CALLER_DOORS;

// witness: apps/server/src/auth/RpcAuthorization.ts | throw new Error(`RPC method ${method} has no declared callers.`); → return { scope: AuthOrchestrationReadScope, door: "read" };
it.effect(
  "AU-WALK: Every RPC of the server's group, called by a Mate's owner, an Admin, a Developer, a Read-only watcher, an owner after the hand-over and a socket without a ticket, runs for exactly the callers whose doors reach the door it declares, while its scope is one a Zerops client carries, and a name it does not declare runs for no one; breaks: a call admits a caller its declared door shuts, or a call nobody declared runs",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        owner: { entry: "operates", role: "OWNER" },
        admin: { entry: "watches", role: "ADMIN" },
        developer: { entry: "watches", role: "BASIC_USER" },
        "read-only": { entry: "watches", role: "READ_ONLY" },
        "handed-over owner": { entry: "operates", role: "OWNER" },
      });
      const callers: ReadonlyArray<
        readonly [Caller, Parameters<typeof rpcScopeAuthorizationLayer>[0], MateActing]
      > = [
        ["owner", yield* admitted(connections, "owner"), "acts"],
        ["admin", yield* admitted(connections, "admin"), "acts"],
        ["developer", yield* admitted(connections, "developer"), "acts"],
        ["read-only", yield* admitted(connections, "read-only"), "acts"],
        ["handed-over owner", yield* admitted(connections, "handed-over owner"), "reads-along"],
        ["no ticket", { connection: undefined }, "acts"],
      ];
      const undeclared = Rpc.make("server.notDeclared");
      const rpcs = [...WsRpcGroup.requests.values(), undeclared];
      const ran: Record<string, Array<Caller>> = {};
      for (const [caller, access, acting] of callers)
        yield* Effect.gen(function* () {
          const authorize = yield* RpcScopeAuthorization;
          for (const rpc of rpcs) {
            let handled = false;
            const handler = Effect.suspend(() => {
              handled = true;
              return Effect.die("handled");
            });
            // A name without callers throws before any handler; the exit records only that none ran.
            yield* Effect.exit(
              Effect.scoped(Effect.suspend(() => authorize(handler, metadata(rpc as never)))),
            );
            if (handled) (ran[rpc._tag] ??= []).push(caller);
          }
        }).pipe(Effect.provide(rpcScopeAuthorizationLayer(access, Effect.succeed(acting))));

      const zeropsScopes: ReadonlyArray<string> = AuthZeropsClientScopes;
      const expected = Object.fromEntries(
        [...WsRpcGroup.requests.keys()].flatMap((method) => {
          const { scope, door } = rpcAccessOf(method);
          const admitted = zeropsScopes.includes(scope)
            ? callers
                .map(([caller]) => caller)
                .filter((caller) => (CALLER_DOORS[caller] as ReadonlyArray<string>).includes(door))
            : [];
          return admitted.length ? [[method, admitted]] : [];
        }),
      );
      expect(ran).toEqual(expected);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | [AuthTerminalOperateScope]: "operate", → [AuthTerminalOperateScope]: "work",
it("AU-WALK-HTTP: The scopes a Zerops connection's HTTP requests carry give each caller only its doors: an owner's ticket every client scope, an Admin's and a Developer's the reads, the review and the container's commands, a Read-only watcher's the reads only; breaks: a Read-only watcher's request reaches the container or its Git, or a colleague's request operates the owner's Mate", () => {
  const reads = [AuthOrchestrationReadScope];
  const container = [AuthReviewWriteScope, AuthExecOperateScope];
  const scopes = (admission: Tickets.TicketAdmission) =>
    [...zeropsSessionScopes(admission)].toSorted();
  expect({
    owner: scopes({ entry: "operates", role: "OWNER" }),
    admin: scopes({ entry: "watches", role: "ADMIN" }),
    developer: scopes({ entry: "watches", role: "BASIC_USER" }),
    "read-only": scopes({ entry: "watches", role: "READ_ONLY" }),
  }).toEqual({
    owner: [...AuthZeropsClientScopes].toSorted(),
    admin: [...reads, ...container].toSorted(),
    developer: [...reads, ...container].toSorted(),
    "read-only": [...reads].toSorted(),
  });
});

/**
 * Every RPC a Read-only watcher reaches (door `read`), each with what it reads: the conversation's
 * record and what Zerops shows Read only, never a byte of the container's files or Git objects
 * (mate-hq spec/sign-in.md, "Read only"). A field's shape decides nothing (a path may name a recorded
 * write): what the server resolves it against does. A new read-door RPC fails here until its author
 * names that.
 */
const READ_DOOR = {
  [ORCHESTRATION_WS_METHODS.subscribeShell]: "the shell's own state",
  [WS_METHODS.serverProbe]: "the server answering",
  [WS_METHODS.serverGetResourceTelemetryHistory]: "telemetry",
  [WS_METHODS.assetsCreateUrl]: "a picture the conversation's record shows (readerMayOpen)",
  [WS_METHODS.mcpServersList]: "the tools list, secrets redacted",
  [WS_METHODS.mcpServersAwaitSignIn]: "how a started sign-in ended",
  [WS_METHODS.subscribeVcsStatus]:
    "the workspace's structure: branch, changed paths and counts, no content",
  [WS_METHODS.zeropsFrameCheck]: "the Mate's own app page's headers",
  [WS_METHODS.zeropsMatePeers]: "HQ's list of the organization's Mates this Mate may ask",
  [WS_METHODS.threadsFileWrites]: "the thread's recorded writes",
  [WS_METHODS.threadsWrittenFile]: "one recorded write, from the record",
  [WS_METHODS.subscribeResourceTelemetry]: "telemetry",
  [WS_METHODS.subscribeZeropsLifecycle]: "lifecycle",
  [WS_METHODS.subscribeZeropsMateCopies]: "the Mate's copies",
  [WS_METHODS.subscribeZeropsAgentAuth]: "which agents are signed in",
  [WS_METHODS.subscribeZeropsStandUpVerdict]: "zcp's stand-up verdict",
  [WS_METHODS.zeropsMateCheckUpdate]: "the release manifest",
  [WS_METHODS.zeropsExtendGrant]: "the caller's own connection",
  [WS_METHODS.subscribeZeropsCrew]: "the crew's feed",
  [WS_METHODS.zeropsCrewFilesGet]: "the crew home's settings",
  [WS_METHODS.zeropsCrewTaskPage]: "a crew task's page",
  [WS_METHODS.subscribeEngineConversation]: "the conversation",
  [WS_METHODS.subscribeEngineRows]: "the conversation",
  [WS_METHODS.engineReadEarlier]: "the conversation",
  [WS_METHODS.engineGetArchivedShellSnapshot]: "the conversation",
  [WS_METHODS.engineReadRun]: "the conversation",
  [WS_METHODS.engineReadDetail]: "the conversation",
  [WS_METHODS.engineReceipt]: "the conversation",
  [WS_METHODS.subscribeServerConfig]: "the server's config, secrets masked",
  [WS_METHODS.subscribeServerLifecycle]: "lifecycle",
} as const;

// witness: apps/server/src/auth/RpcAuthorization.ts | [WS_METHODS.reviewGetDiffPreview]: { scope: AuthReviewWriteScope, door: "work" }, → [WS_METHODS.reviewGetDiffPreview]: { scope: AuthReviewWriteScope, door: "read" },
it("AU-READDOOR: The read door is the named list of RPCs, each named with what it resolves its input against (the conversation's record, Zerops' Read-only view, the workspace's structure), so a reader selects only among what is published to it; breaks: an RPC that reads the container's files or Git joins the read door unnamed", () => {
  const readDoor = [...WsRpcGroup.requests.keys()].filter(
    (method) => rpcAccessOf(method).door === "read",
  );
  expect(readDoor.toSorted()).toEqual(Object.keys(READ_DOOR).toSorted());
});

// witness: apps/server/src/auth/RpcAuthorization.ts | [WS_METHODS.reviewGetDiffFileContents]: { scope: AuthReviewWriteScope, door: "work" }, → [WS_METHODS.reviewGetDiffFileContents]: { scope: AuthReviewWriteScope, door: "read" },
it.effect(
  "AU-H1: A Read-only watcher's every review call is refused before the review runs, whatever folder, ref, commit, path or side it names (Jan's re-audit H-1: HEAD~1, a root commit, a tracked unchanged file, a branch range), while a Basic-user watcher's and the owner's run, and the Read-only watcher still reads the thread's recorded writes; breaks: a Read-only watcher reads a file or the history of the container's Git through the review",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        "read-only": { entry: "watches", role: "READ_ONLY" },
        "basic-user": { entry: "watches", role: "BASIC_USER" },
        owner: { entry: "operates", role: "OWNER" },
      });
      const attacks: ReadonlyArray<readonly [string, unknown]> = [
        [WS_METHODS.reviewGetDiffPreview, { cwd: "/var/www/app" }],
        [WS_METHODS.reviewGetDiffPreview, { cwd: "/var/www/app", baseRef: "HEAD~1" }],
        [WS_METHODS.reviewGetDiffPreview, { cwd: "/var/www/app", commit: "0123456789abcdef" }],
        [WS_METHODS.reviewGetDiffPreview, { cwd: "/var/www/other-worktree", file: "deploy.conf" }],
        [
          WS_METHODS.reviewGetDiffFileContents,
          {
            cwd: "/var/www/app",
            sourceKind: "branch-range",
            changeType: "change",
            baseRef: "HEAD~1",
            headRef: "HEAD~1",
            oldPath: "removed-secret.txt",
            newPath: "removed-secret.txt",
          },
        ],
        [
          WS_METHODS.reviewGetDiffFileContents,
          {
            cwd: "/var/www/app",
            sourceKind: "working-tree",
            changeType: "change",
            baseRef: "HEAD",
            headRef: "HEAD",
            oldPath: "deploy.conf",
            newPath: "deploy.conf",
          },
        ],
      ];
      const run = (access: Parameters<typeof rpcScopeAuthorizationLayer>[0]) =>
        Effect.gen(function* () {
          const authorize = yield* RpcScopeAuthorization;
          const out: Array<string> = [];
          for (const [method, payload] of attacks) {
            const rpc = WsRpcGroup.requests.get(method)!;
            let handled = false;
            const handler = Effect.suspend(() => {
              handled = true;
              return Effect.die("handled");
            });
            const exit = yield* Effect.exit(
              Effect.scoped(authorize(handler, { ...metadata(rpc), payload })),
            );
            out.push(handled ? "ran" : (refusal(exit) ?? "missing typed refusal"));
          }
          return out;
        }).pipe(Effect.provide(rpcScopeAuthorizationLayer(access, Effect.succeed("acts"))));
      const readOnly = yield* admitted(connections, "read-only");
      expect(yield* run(readOnly)).toEqual(attacks.map(() => REFUSED));
      expect(yield* run(yield* admitted(connections, "basic-user"))).toEqual(
        attacks.map(() => "ran"),
      );
      expect(yield* run(yield* admitted(connections, "owner"))).toEqual(attacks.map(() => "ran"));
      expect(yield* run({ connection: undefined })).toEqual(attacks.map(() => REFUSED));
      // A session outside Zerops is admitted by its scope, as before.
      expect(yield* run({ scopes: [AuthReviewWriteScope] })).toEqual(attacks.map(() => "ran"));
      expect(yield* run({ scopes: [AuthOrchestrationReadScope] })).toEqual(
        attacks.map(() => REFUSED),
      );
      expect(
        yield* verdicts(
          [WS_METHODS.threadsFileWrites, WS_METHODS.threadsWrittenFile],
          readOnly,
          "acts",
        ),
      ).toEqual(each([WS_METHODS.threadsFileWrites, WS_METHODS.threadsWrittenFile], "ran"));
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | [AuthReviewWriteScope]: "read", → [AuthReviewWriteScope]: "work",
it.effect(
  "AU-H1-SESSION: A session outside Zerops that holds the review scope reaches the read door by it, never the container's: moving the review to the work door gives no session the container's files; breaks: a review-only session opens a reader's closed paths (pictures by path, folders outside the workspace)",
  () =>
    Effect.gen(function* () {
      expect(
        yield* rpcCallerReach({ scopes: [AuthReviewWriteScope] }, Effect.succeed("acts")),
      ).toEqual({ read: true, work: false, administer: false, operate: false });
      expect(
        yield* rpcCallerReach({ scopes: [AuthTerminalOperateScope] }, Effect.succeed("acts")),
      ).toEqual({ read: false, work: true, administer: true, operate: false });
    }),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | !pageSends(rpc._tag, payload) → true
it.effect(
  "AU-BROWSER: What a page reads and sends by itself passes while HQ refuses the browser's first work",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({ operator: { entry: "operates", role: "BASIC_USER" } });
      const access = yield* admitted(connections, "operator");
      const ran: string[] = [];
      let checked = 0;
      const automatic = [
        WS_METHODS.serverReportClientActivity,
        WS_METHODS.engineRecordPageHeight,
        WS_METHODS.subscribeZeropsComputers,
        WS_METHODS.subscribeTerminalEvents,
        WS_METHODS.subscribeTerminalMetadata,
        WS_METHODS.zeropsComputerPicture,
        WS_METHODS.enginePrepareSession,
        WS_METHODS.designsMadeOffer,
        WS_METHODS.designsPageFraming,
        WS_METHODS.subscribeEngineRows,
        WS_METHODS.projectsReadFile,
      ];
      yield* Effect.gen(function* () {
        const authorize = yield* RpcScopeAuthorization;
        for (const name of [...automatic, WS_METHODS.engineSend]) {
          const rpc = WsRpcGroup.requests.get(name)!;
          const handler = Effect.sync(() => {
            ran.push(name);
          }).pipe(Effect.andThen(Effect.die("handled")));
          const exit = yield* Effect.exit(Effect.scoped(authorize(handler, metadata(rpc))));
          if (name === WS_METHODS.engineSend) expect(refusal(exit)).toBe(REFUSED);
        }
      }).pipe(
        Effect.provide(
          rpcScopeAuthorizationLayer(
            access,
            Effect.succeed("acts"),
            Stream.never,
            Effect.sync(() => {
              checked++;
              return false;
            }),
          ),
        ),
      );
      expect(checked).toBe(1);
      expect(ran).toEqual(automatic);
    }),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | reply === true && TERMINAL_ANSWERS.test(data) → reply === true
it.effect(
  "AU-TERMSHOWN: A page that shows an open terminal again gives no work, and its first typed line does; breaks: a person's computers close because they opened Mate in a new browser",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({ operator: { entry: "operates", role: "BASIC_USER" } });
      const access = yield* admitted(connections, "operator");
      const at = { threadId: "t", terminalId: "1" };
      const attach = (env?: object) =>
        [
          WS_METHODS.terminalAttach,
          { ...at, cwd: "/var/www", restartIfNotRunning: true, env },
        ] as const;
      const write = (data: string, reply?: true) =>
        [WS_METHODS.terminalWrite, { ...at, data, reply }] as const;
      const shows = [
        attach(),
        attach({ T3CODE_PROJECT_ROOT: "/var/www", T3CODE_WORKTREE_PATH: "/var/www/a" }),
        [WS_METHODS.terminalResize, { ...at, cols: 80, rows: 24 }],
        [WS_METHODS.serverRefreshProviders, {}],
        write("\u001b[?62;22c", true),
        write("\u001b]10;rgb:ffff/ffff/ffff\u001b\\\u001b[24;80R", true),
        write("\u001bP>|ghostty 1.0\u001b\\", true),
      ] as const;
      const works = [
        attach({ T3CODE_PROJECT_ROOT: "/var/www", BASH_ENV: "/tmp/x" }),
        [WS_METHODS.terminalOpen, { ...at, cwd: "/var/www" }],
        write("l"),
        write("\u001b[A"),
        write("computer run\r", true),
        write("\u001b[0nls\r", true),
        write("\u001b]10;x\nls\u0007", true),
      ] as const;
      const asked: unknown[] = [];
      let now: unknown;
      yield* Effect.gen(function* () {
        const authorize = yield* RpcScopeAuthorization;
        for (const [name, payload] of [...shows, ...works]) {
          now = [name, payload];
          const rpc = WsRpcGroup.requests.get(name)!;
          yield* Effect.exit(
            Effect.scoped(authorize(Effect.die("handled"), { ...metadata(rpc), payload })),
          );
        }
      }).pipe(
        Effect.provide(
          rpcScopeAuthorizationLayer(
            access,
            Effect.succeed("acts"),
            Stream.never,
            Effect.sync(() => {
              asked.push(now);
              return true;
            }),
          ),
        ),
      );
      expect(asked).toEqual(works);
    }),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | || takesAway(rpc._tag, payload) → || false
it.effect(
  "AU-TAKES: While HQ is silent a Stop, Files only, Disconnect and every other call that only takes away goes at once, and what gives waits for its word; breaks: somebody who wants the Mate off their computer reads that Mate can't check their browser",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({ operator: { entry: "operates", role: "BASIC_USER" } });
      const access = yield* admitted(connections, "operator");
      const act = (act: object) => [WS_METHODS.zeropsComputerAct, { computer: "c", act }] as const;
      const takes = [
        [WS_METHODS.engineStop, {}],
        [WS_METHODS.terminalClose, {}],
        [WS_METHODS.zeropsCrewCommand, { _tag: "stop" }],
        act({ kind: "stop", run: "1" }),
        act({ kind: "stop-all" }),
        act({ kind: "files-only" }),
        act({ kind: "lend-less" }),
        act({ kind: "ask-on-entry" }),
        act({ kind: "forget-devices" }),
        act({ kind: "apps", on: false }),
        act({ kind: "go-ahead", on: false }),
        act({ kind: "refuse" }),
        act({ kind: "forget" }),
      ] as const;
      const gives = [
        [WS_METHODS.zeropsCrewCommand, { _tag: "start" }],
        act({ kind: "apps", on: true }),
        act({ kind: "go-ahead", on: true }),
        act({ kind: "go-on", stopped: 1 }),
        act({ kind: "open-door", random: "r", key: "k", signature: "s" }),
        act({ kind: "click", x: 1, y: 1 }),
        act({ kind: "let-in" }),
      ] as const;
      const passed: unknown[] = [];
      yield* Effect.gen(function* () {
        const authorize = yield* RpcScopeAuthorization;
        for (const [name, payload] of [...takes, ...gives]) {
          const rpc = WsRpcGroup.requests.get(name)!;
          const handler = Effect.sync(() => {
            passed.push([name, payload]);
          }).pipe(Effect.andThen(Effect.die("handled")));
          yield* Effect.exit(Effect.scoped(authorize(handler, { ...metadata(rpc), payload })));
        }
      }).pipe(
        Effect.provide(
          rpcScopeAuthorizationLayer(
            access,
            Effect.succeed("acts"),
            Stream.never,
            Effect.succeed(false),
          ),
        ),
      );
      expect(passed).toEqual(takes);
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | "key_without_project", →
it.effect(
  "AU-KEYPROJECT: Even the operator cannot send or open a terminal while the key has no project",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({ operator: { entry: "operates", role: "BASIC_USER" } });
      const operator = yield* admitted(connections, "operator");
      const owner = ZeropsUserId.make("operator");
      const acting = actingIn(
        owner,
        { kind: "not-linked", refusal: "key_without_project" },
        zeropsSubjectOf(owner),
      );
      const actions = [WS_METHODS.engineSend, WS_METHODS.terminalOpen];
      expect(yield* verdicts(actions, operator, acting)).toEqual(each(actions, REFUSED));
      expect(acting).toBe("key_without_project");
    }).pipe(Effect.scoped),
);
