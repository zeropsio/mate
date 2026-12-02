import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  AuthExecOperateScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  AuthReviewWriteScope,
  AuthTerminalOperateScope,
  EnvironmentAuthorizationError,
  ORCHESTRATION_WS_METHODS,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
  ZeropsUserId,
} from "@t3tools/contracts";
import { KeyLinkDown } from "@t3tools/shared/mateLink";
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
import {
  requiredScopeForRpcMethod,
  rpcScopeAuthorizationLayer,
  zeropsConnectionAccess,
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

const everyScope = [
  AuthOrchestrationReadScope,
  AuthOrchestrationOperateScope,
  AuthTerminalOperateScope,
  AuthExecOperateScope,
  AuthReviewWriteScope,
];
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

// witness: apps/server/src/auth/RpcAuthorization.ts | return canWatch ? effect : Effect.fail(rpcWatcherError(requiredScope)); → return effect;
it.effect(
  "AU19: A role-free watcher ticket opens the live conversation and the RPC gate gives shared actions, terminal reads and container reads beyond the conversation a typed refusal before the handler runs; breaks: a Read-only watcher reads the container's files or database",
  () =>
    Effect.gen(function* () {
      const connections = yield* registry;
      const frame = yield* Schema.decodeUnknownEffect(KeyLinkDown)({
        ...ticketClaims,
        type: "watch-ticket",
        entry: "watches",
        ticket: "watch",
      });
      expect(frame.type).toBe("watch-ticket");
      if (frame.type !== "watch-ticket") throw new Error("expected watch ticket");
      expect(yield* Effect.flatten(connections.ticket(frame, () => true))).toBe("open");
      const connection = Option.getOrThrow(
        yield* connections.admit({ ticket: "watch" }, Effect.void),
      );
      const reads = [
        ORCHESTRATION_WS_METHODS.subscribeShell,
        WS_METHODS.subscribeEngineConversation,
        WS_METHODS.subscribeEngineRows,
        WS_METHODS.engineReadEarlier,
        WS_METHODS.engineReadRun,
        WS_METHODS.engineReadDetail,
        WS_METHODS.reviewGetDiffPreview,
        WS_METHODS.reviewGetDiffFileContents,
      ];
      const writesAndTerminal = [
        WS_METHODS.engineSend,
        WS_METHODS.engineAnswer,
        WS_METHODS.engineStop,
        WS_METHODS.engineContinue,
        WS_METHODS.engineDismiss,
        WS_METHODS.engineRecordPageHeight,
        WS_METHODS.serverReportClientActivity,
        WS_METHODS.zeropsCrewCommand,
        WS_METHODS.gitRunStackedAction,
        WS_METHODS.zeropsDraftPreview,
        WS_METHODS.zeropsMateUpdate,
        WS_METHODS.serverUpdateSettings,
        WS_METHODS.projectsWriteFile,
        WS_METHODS.execRun,
        WS_METHODS.attachmentsCreateUploadUrl,
        WS_METHODS.terminalOpen,
        WS_METHODS.terminalAttach,
        WS_METHODS.terminalWrite,
        WS_METHODS.terminalResize,
        WS_METHODS.terminalClear,
        WS_METHODS.terminalRestart,
        WS_METHODS.terminalClose,
        WS_METHODS.subscribeTerminalEvents,
        WS_METHODS.subscribeTerminalMetadata,
        WS_METHODS.filesystemBrowse,
        WS_METHODS.projectsReadFile,
        WS_METHODS.projectsSearchContents,
        WS_METHODS.zeropsDataConsoleCall,
        WS_METHODS.subscribeZeropsBrowserStream,
        WS_METHODS.serverGetProcessDiagnostics,
      ];
      expect(
        yield* verdicts(
          [...reads, ...writesAndTerminal],
          zeropsConnectionAccess(connection),
          "acts",
        ),
      ).toEqual({
        ...each(reads, "ran"),
        ...each(writesAndTerminal, REFUSED),
      });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/auth/RpcAuthorization.ts | if (current.watching && !personalRun) { → if (current.watching) {
it.effect(
  "AU21: A Mate reader can check, start and stop a personal Accepted-version run under a watch ticket or an operating grant, subject to HQ's key safety refusal",
  () =>
    Effect.gen(function* () {
      const methods = [
        WS_METHODS.zeropsRunVersionCheck,
        WS_METHODS.zeropsRunVersionStart,
        WS_METHODS.zeropsRunVersionStop,
      ];
      const watch = { scopes: [AuthOrchestrationReadScope], watching: true };
      expect(yield* verdicts(methods, watch, "reads-along")).toEqual(each(methods, "ran"));
      expect(yield* verdicts(methods, { scopes: everyScope }, "reads-along")).toEqual(
        each(methods, "ran"),
      );
      expect(yield* verdicts(methods, { scopes: [] }, "reads-along")).toEqual(
        each(methods, REFUSED),
      );
      expect(yield* verdicts(methods, watch, "key_too_wide")).toEqual(each(methods, REFUSED));
    }),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | connection.admission = consumed.admission; → connection.admission = connection.admission;
it.effect(
  "AU20: An explicit extension replaces admission and ends a terminal stream when operation ends, while a ticket without standing keeps the current admission",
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
      const access = Effect.map(connections.current(ticket), (current) =>
        zeropsConnectionAccess(Option.getOrUndefined(current)),
      );
      const rpc = WsRpcGroup.requests.get(WS_METHODS.subscribeTerminalEvents);
      if (rpc === undefined) throw new Error("terminal RPC is missing");
      const started = yield* Deferred.make<void>();
      const terminal = yield* Effect.gen(function* () {
        const authorize = yield* RpcScopeAuthorization;
        const stream = Effect.andThen(Deferred.succeed(started, undefined), Effect.never);
        return yield* Effect.exit(authorize(stream, metadata(rpc)));
      }).pipe(
        Effect.provide(rpcScopeAuthorizationLayer(access, Effect.succeed("acts"))),
        Effect.forkChild,
      );
      yield* Deferred.await(started);
      yield* Effect.flatten(
        connections.ticket(
          {
            ...ticketClaims,
            type: "watch-ticket",
            ticket: "watch",
            entry: "watches",
          },
          () => true,
        ),
      );
      expect(Option.isSome(yield* connections.extend(connectionId, "watch"))).toBe(true);
      expect(Option.getOrThrow(yield* connections.current(ticket)).admission).toEqual({
        entry: "watches",
      });
      expect(refusal(yield* Fiber.join(terminal))).toBe(REFUSED);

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
      });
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

// witness: apps/server/src/auth/RpcAuthorization.ts | if (!ADMINISTERED_UNDER_OPERATE.has(rpc._tag)) → if (ADMINISTERED_UNDER_OPERATE.has(rpc._tag))
it.effect(
  "AU14: In someone else's Mate the gate refuses shared actions (message, stop an agent turn, answer, terminal, command, Git, agent sign-in, settings, MCP, crew press) even for a project admin, leaves reads open, and allows only the Mate's owner or a project admin to update it",
  () =>
    Effect.gen(function* () {
      const acting = [
        WS_METHODS.engineSend,
        WS_METHODS.engineStop,
        WS_METHODS.engineAnswer,
        WS_METHODS.terminalOpen,
        WS_METHODS.terminalWrite,
        WS_METHODS.execRun,
        WS_METHODS.vcsPull,
        WS_METHODS.gitRunStackedAction,
        WS_METHODS.zeropsAgentLoginStart,
        WS_METHODS.serverUpdateSettings,
        WS_METHODS.mcpServersAdd,
        WS_METHODS.zeropsCrewCommand,
      ];
      const reading = [
        WS_METHODS.subscribeEngineConversation,
        WS_METHODS.subscribeTerminalEvents,
        WS_METHODS.subscribeTerminalMetadata,
        WS_METHODS.reviewGetDiffPreview,
        WS_METHODS.zeropsDataConsoleCall,
      ];
      const update = WS_METHODS.zeropsMateUpdate;
      const methods = [...acting, ...reading, update];

      expect(yield* verdicts(methods, { scopes: everyScope }, "acts")).toEqual(
        each(methods, "ran"),
      );
      expect(
        yield* verdicts(methods, { scopes: everyScope, administers: true }, "reads-along"),
      ).toEqual({
        ...each(acting, REFUSED),
        ...each(reading, "ran"),
        [update]: "ran",
      });
      expect(yield* verdicts(methods, { scopes: everyScope }, "reads-along")).toEqual({
        ...each(acting, REFUSED),
        ...each(reading, "ran"),
        [update]: REFUSED,
      });
    }),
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
