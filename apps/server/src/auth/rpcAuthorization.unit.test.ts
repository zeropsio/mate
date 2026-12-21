import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  AuthOrchestrationReadScope,
  ORCHESTRATION_WS_METHODS,
  EnvironmentAuthorizationError,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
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
import * as Schema from "effect/Schema";
import * as Headers from "effect/http/Headers";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcMessage from "effect/rpc/RpcMessage";
import * as TestClock from "effect/testing/TestClock";

import * as Connections from "../zerops/ZeropsConnections.ts";
import type { MateActing } from "../zerops/ZeropsHqLink.ts";
import * as Tickets from "../zerops/ZeropsTicketDoor.ts";
import { requiredScopeForRpcMethod, rpcScopeAuthorizationLayer } from "./RpcAuthorization.ts";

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
const registry = (answers: Record<string, Tickets.TicketAdmission | undefined>) =>
  Connections.make.pipe(
    Effect.provideService(
      Tickets.ZeropsTicketDoor,
      Tickets.ZeropsTicketDoor.of({
        redeem: (ticket) =>
          Effect.succeed(
            Object.hasOwn(answers, ticket)
              ? {
                  kind: "admitted",
                  userId: ZeropsUserId.make("project-reader"),
                  sessionId: "hq-session",
                  admission: answers[ticket],
                  grantSeconds: 900,
                  askedAtMs: 0,
                }
              : { kind: "refused" },
          ),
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
  "AU22: A connection's RPC is admitted by its door from its ticket's role and the conversation's standing: Zerops' Read-only view from Read-only, the container's reads, terminal and runs from Basic user, the conversation's and the Mate's own verbs only to whom HQ lets operate while they act; breaks: a Read-only colleague reads the container's files, a Basic-user colleague is refused the terminal Zerops gives them, or a colleague sends in the owner's conversation",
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
      const work = [WS_METHODS.projectsReadFile, WS_METHODS.terminalOpen];
      const administer = WS_METHODS.zeropsMateUpdate;
      const operate = WS_METHODS.engineSend;
      const methods = [read, ...work, administer, operate];

      expect(yield* verdicts(methods, readOnly, "acts")).toEqual({
        [read]: "ran",
        ...each(work, REFUSED),
        [administer]: REFUSED,
        [operate]: REFUSED,
      });
      expect(yield* verdicts(methods, basicUser, "acts")).toEqual({
        ...each([read, ...work, administer], "ran"),
        [operate]: REFUSED,
      });
      expect(yield* verdicts(methods, operator, "acts")).toEqual(each(methods, "ran"));
      for (const acting of ["reads-along", "key_too_wide"] as const)
        expect(yield* verdicts(methods, operator, acting)).toEqual({
          ...each([read, ...work, administer], "ran"),
          [operate]: REFUSED,
        });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | connection.admission = answer.admission; → connection.admission = connection.admission;
it.effect(
  "AU20: An explicit extension replaces admission and ends each open stream whose door the new admission shuts, the operate door's when operation ends and the container's when the role drops to Read only, while a ticket without standing keeps the current admission",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry({
        opener: { entry: "operates", role: "ADMIN" },
        watch: { entry: "watches", role: "ADMIN" },
        "without-standing": undefined,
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
      const macStream = yield* held(WS_METHODS.subscribeZeropsMacStream);
      const terminal = yield* held(WS_METHODS.subscribeTerminalEvents);
      expect((yield* connections.extend(connectionId, "watch")).kind).toBe("extended");
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
        role: "ADMIN",
      });
      expect(refusal(yield* Fiber.join(macStream))).toBe(REFUSED);
      expect(terminal.pollUnsafe()).toBeUndefined();

      expect((yield* connections.extend(connectionId, "without-standing")).kind).toBe("extended");
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
        role: "ADMIN",
      });
      expect((yield* connections.extend(connectionId, "read-only")).kind).toBe("extended");
      expect(refusal(yield* Fiber.join(terminal))).toBe(REFUSED);
      expect((yield* connections.extend(connectionId, "operator")).kind).toBe("extended");
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "operates",
        role: "BASIC_USER",
      });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | if (!Object.hasOwn(RPC_REQUIRED_SCOPES, method)) { → if (!(method in RPC_REQUIRED_SCOPES)) {
it.effect(
  "AU15: Every RPC of the server's group declares exactly one scope, checked before its handler runs, and an RPC name without one is refused",
  () =>
    Effect.gen(function* () {
      const unscoped = (methods: Iterable<string>) =>
        [...methods].filter((method) => {
          try {
            requiredScopeForRpcMethod(method);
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

// witness: apps/server/src/auth/RpcAuthorization.ts | [ORCHESTRATION_WS_METHODS.getWorkflowScript]: "work", → [ORCHESTRATION_WS_METHODS.getWorkflowScript]: "read",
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
  "AU-HANDOVER: An operating connection's open operate-door stream ends once HQ names another owner while its ticket still stands, and its container streams stay open; breaks: a former owner keeps receiving the Mac stream after the hand-over",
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
      const macStream = yield* held(WS_METHODS.subscribeZeropsMacStream);
      const terminal = yield* held(WS_METHODS.subscribeTerminalEvents);
      yield* TestClock.adjust("1 second");
      // A change that leaves the owner acting keeps the stream.
      yield* PubSub.publish(moved, undefined);
      yield* TestClock.adjust("1 second");
      expect(macStream.pollUnsafe()).toBeUndefined();

      yield* Ref.set(acting, "reads-along");
      yield* PubSub.publish(moved, undefined);
      const ended = yield* Effect.raceFirst(
        Effect.map(Fiber.join(macStream), refusal),
        Effect.as(TestClock.adjust(Duration.minutes(1)), "still open"),
      );
      expect(ended).toBe(REFUSED);
      expect(terminal.pollUnsafe()).toBeUndefined();
    }).pipe(Effect.scoped),
);
