import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  AuthOrchestrationReadScope,
  EnvironmentAuthorizationError,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
  ZeropsUserId,
} from "@t3tools/contracts";
import { TicketDown } from "@t3tools/shared/mateLink";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Headers from "effect/http/Headers";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcMessage from "effect/rpc/RpcMessage";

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

const registry = Effect.gen(function* () {
  const tickets = yield* Tickets.make;
  return yield* Connections.make.pipe(Effect.provideService(Tickets.ZeropsTicketDoor, tickets));
}).pipe(Effect.provide(NodeCrypto.layer));

const ticketClaims = {
  userId: ZeropsUserId.make("project-reader"),
  sessionId: "hq-session",
  expiresIn: 60,
  grantSeconds: 900,
} as const;

/** Opens a connection on one ticket HQ sent and answers its RPC access. */
const admitted = (connections: Connections.ZeropsConnections["Service"], frame: unknown) =>
  Effect.gen(function* () {
    const ticket = yield* Schema.decodeUnknownEffect(TicketDown)(frame);
    expect(yield* Effect.flatten(connections.ticket(ticket, () => true))).toBe("open");
    const connection = yield* connections.admit({ ticket: ticket.ticket }, Effect.void);
    return { connection: Option.getOrThrow(connection) };
  });

// witness: apps/server/src/auth/RpcAuthorization.ts | admission.entry === "operates" && actingNow === "acts" ? "operates" : "reads"; → actingNow === "acts" ? "operates" : "reads";
it.effect(
  "AU22: A connection's RPC is admitted by its door from its ticket's role and the conversation's standing: Zerops' Read-only view from Read-only, the container's reads, terminal and runs from Basic user, the conversation's and the Mate's own verbs only to whom HQ lets operate while they act; breaks: a Read-only colleague reads the container's files, a Basic-user colleague is refused the terminal Zerops gives them, or a colleague sends in the owner's conversation",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry;
      const watch = (ticket: string, role: string) =>
        admitted(connections, {
          ...ticketClaims,
          type: "watch-ticket",
          entry: "watches",
          ticket,
          role,
        });
      const readOnly = yield* watch("read-only", "READ_ONLY");
      const basicUser = yield* watch("basic-user", "BASIC_USER");
      const operator = yield* admitted(connections, {
        ...ticketClaims,
        type: "ticket",
        entry: "operates",
        ticket: "operator",
        role: "BASIC_USER",
      });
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

// witness: apps/server/src/zerops/ZeropsConnections.ts | connection.admission = consumed.admission; → connection.admission = connection.admission;
it.effect(
  "AU20: An explicit extension replaces admission and ends each open stream whose door the new admission shuts, the operate door's when operation ends and the container's when the role drops to Read only, while a ticket without standing keeps the current admission",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry;
      const { connectionId, ticket } = yield* Effect.gen(function* () {
        yield* Effect.flatten(
          connections.ticket(
            {
              ...ticketClaims,
              type: "ticket",
              ticket: "opener",
              role: "ADMIN",
            },
            () => true,
          ),
        );
        return Option.getOrThrow(yield* connections.admit({ ticket: "opener" }, Effect.void));
      });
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
      yield* Effect.flatten(
        connections.ticket(
          {
            ...ticketClaims,
            type: "watch-ticket",
            ticket: "watch",
            entry: "watches",
            role: "ADMIN",
          },
          () => true,
        ),
      );
      expect(Option.isSome(yield* connections.extend(connectionId, "watch"))).toBe(true);
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
        role: "ADMIN",
      });
      expect(refusal(yield* Fiber.join(macStream))).toBe(REFUSED);
      expect(terminal.pollUnsafe()).toBeUndefined();

      yield* Effect.flatten(
        connections.ticket(
          {
            ...ticketClaims,
            type: "ticket",
            ticket: "without-standing",
          },
          () => true,
        ),
      );
      expect(Option.isSome(yield* connections.extend(connectionId, "without-standing"))).toBe(true);
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
        role: "ADMIN",
      });
      yield* Effect.flatten(
        connections.ticket(
          {
            ...ticketClaims,
            type: "watch-ticket",
            ticket: "read-only",
            entry: "watches",
            role: "READ_ONLY",
          },
          () => true,
        ),
      );
      expect(Option.isSome(yield* connections.extend(connectionId, "read-only"))).toBe(true);
      expect(refusal(yield* Fiber.join(terminal))).toBe(REFUSED);
      yield* Effect.flatten(
        connections.ticket(
          {
            ...ticketClaims,
            type: "ticket",
            ticket: "operator",
            role: "BASIC_USER",
            entry: "operates",
          },
          () => true,
        ),
      );
      expect(Option.isSome(yield* connections.extend(connectionId, "operator"))).toBe(true);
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
      const operates = [WS_METHODS.engineSend, WS_METHODS.terminalWrite, WS_METHODS.execRun];
      expect(
        yield* verdicts([...reads, ...operates], { scopes: [AuthOrchestrationReadScope] }, "acts"),
      ).toEqual({ ...each(reads, "ran"), ...each(operates, REFUSED) });
    }),
);
