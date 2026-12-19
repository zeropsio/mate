import type { OpencodeClient } from "@opencode-ai/sdk/v2";
import {
  ClaudeSettings,
  EventId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderItemId,
  ThreadId,
  TurnId,
  type ProviderEvent,
  type ServerProvider,
} from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Scope from "effect/Scope";
import * as Sink from "effect/Sink";
import * as Stdio from "effect/Stdio";
import * as Ref from "effect/Ref";
import * as RegExpUtils from "effect/RegExp";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { makeAntigravityProvider } from "../Layers/AntigravityProvider.ts";
import { probeClaudeWorkspaceSnapshot } from "../Layers/ClaudeProvider.ts";
import { compactBoundaryTokenUsageSnapshot } from "../claude/ClaudeTokenUsage.ts";

import * as CodexClient from "effect-codex-app-server/client";

import { makeCodexWithdrawnReplies } from "../Layers/CodexAdapter.ts";
import { makeCodexMcpLogins, type CodexMcpLoginStart } from "../Layers/codexMcpLogins.ts";
import { routeCodexChildNotification } from "../Layers/CodexSessionRuntime.ts";
import { makeManagedServerProvider } from "../makeManagedServerProvider.ts";
import {
  buildOpenCodePermissionRules,
  OpenCodeRuntimeError,
  resolveOpenCodeServerPassword,
  toOpenCodePermissionReply,
  verifyOpenCodeServerVersion,
} from "../opencodeRuntime.ts";
import { pendingWorkspaceRescans, workspaceScanWanted } from "../workspaceSnapshots.ts";
import { ProviderInstanceRegistryMutableLayer } from "../Layers/ProviderInstanceRegistryLive.ts";
import type { AnyProviderDriver, ProviderInstance } from "../ProviderDriver.ts";
import { ProviderInstanceRegistryMutator } from "../Services/ProviderInstanceRegistryMutator.ts";

function actionFor(
  runtimeMode: Parameters<typeof buildOpenCodePermissionRules>[0],
  permission: string,
  target = "*",
) {
  // OpenCode uses the last matching rule. Its wildcards, in a permission's
  // name as in its pattern, match directory separators.
  const matches = (wildcard: string, value: string) =>
    new RegExp(`^${RegExpUtils.escape(wildcard).replaceAll("\\*", ".*")}$`, "s").test(value);
  return buildOpenCodePermissionRules(runtimeMode).findLast(
    (rule) => matches(rule.permission, permission) && matches(rule.pattern, target),
  )?.action;
}

const supervisedModes = ["approval-required", "auto-accept-edits", "auto"] as const;

// witness: apps/server/src/provider/opencodeRuntime.ts | { permission: "read", pattern: "*.env.*", action: "ask" }, → { permission: "read", pattern: "*.env.*", action: "allow" },
it("PA1: Under supervised, auto-accept-edits and auto, OpenCode reads, searches and updates tasks in the workspace without asking, asks before reading an env file but not its example, and asks before a command, a web fetch or search, an outside directory, a repeated loop or an unknown tool", () => {
  for (const runtimeMode of supervisedModes) {
    for (const permission of ["read", "glob", "grep", "lsp", "skill", "todowrite"]) {
      expect(actionFor(runtimeMode, permission, "src/index.ts"), permission).toBe("allow");
    }
    for (const target of [".env", ".env.local", "config/service.env", "config/service.env.local"]) {
      expect(actionFor(runtimeMode, "read", target), target).toBe("ask");
    }
    for (const target of [".env.example", "config/service.env.example"]) {
      expect(actionFor(runtimeMode, "read", target), target).toBe("allow");
    }
    for (const permission of [
      "bash",
      "webfetch",
      "websearch",
      "external_directory",
      "doom_loop",
      "custom_tool",
    ]) {
      expect(actionFor(runtimeMode, permission), permission).toBe("ask");
    }
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | const editAction = runtimeMode === "auto-accept-edits" ? "allow" : "ask"; → const editAction = runtimeMode === "approval-required" ? "ask" : "allow";
it("PA2: OpenCode pre-approves edits only under auto-accept-edits, keeps asking under supervised and auto (it has no reviewer), and allows everything, outside directories included, only under full access", () => {
  expect(actionFor("auto-accept-edits", "edit")).toBe("allow");
  expect(actionFor("approval-required", "edit")).toBe("ask");
  expect(actionFor("auto", "edit")).toBe("ask");
  expect(buildOpenCodePermissionRules("full-access")).toEqual([
    { permission: "*", pattern: "*", action: "allow" },
    { permission: "external_directory", pattern: "*", action: "allow" },
  ]);
});

// witness: apps/server/src/provider/opencodeRuntime.ts | { permission: "zerops_*", pattern: "*", action: "allow" }, → { permission: "zerops*", pattern: "*", action: "allow" },
it("PA3: In every supervised mode OpenCode runs the Zerops tools (`zerops_…`) without asking, and still asks for a tool whose name only starts with `zerops`", () => {
  for (const runtimeMode of supervisedModes) {
    expect(actionFor(runtimeMode, "zerops_zerops_discover"), runtimeMode).toBe("allow");
    expect(actionFor(runtimeMode, "zeropsish_tool"), runtimeMode).toBe("ask");
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | return "once"; → return "always";
it("PA4: A person's approval reaches OpenCode as once for accept, always for this thread and for always, and reject for decline and for cancel", () => {
  for (const [decision, reply] of [
    ["accept", "once"],
    ["acceptForSession", "always"],
    ["acceptAlways", "always"],
    ["decline", "reject"],
    ["cancel", "reject"],
  ] as const) {
    expect(toOpenCodePermissionReply(decision), decision).toBe(reply);
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | if (input.external) { → if (input.external && input.environment === undefined) {
it("PA5: The OpenCode server password is the settings' one when set; otherwise a local server takes the launch environment's, and an external server never gets an inherited or launch-environment password", () => {
  expect(
    resolveOpenCodeServerPassword(
      { external: false, environment: { OPENCODE_SERVER_PASSWORD: " env password " } },
      {},
    ),
  ).toBe(" env password ");
  expect(
    resolveOpenCodeServerPassword({ external: false, serverPassword: " settings password " }, {}),
  ).toBe(" settings password ");
  expect(
    resolveOpenCodeServerPassword(
      {
        external: false,
        serverPassword: "settings-password",
        environment: { OPENCODE_SERVER_PASSWORD: "environment-password" },
      },
      {},
    ),
  ).toBe("settings-password");
  expect(
    resolveOpenCodeServerPassword(
      { external: true, environment: { OPENCODE_SERVER_PASSWORD: "local-secret" } },
      { OPENCODE_SERVER_PASSWORD: "inherited-secret" },
    ),
  ).toBeUndefined();
});

// witness: apps/server/src/provider/opencodeRuntime.ts | if (compareSemverVersions(health.version, MINIMUM_OPENCODE_VERSION) < 0) { → if (compareSemverVersions(health.version, MINIMUM_OPENCODE_VERSION) <= 0) {
it.effect(
  "PA6: Mate accepts an OpenCode server at v1.14.19 and refuses one below it or one whose health answer is unhealthy, unversioned or not a version",
  () =>
    Effect.gen(function* () {
      for (const [data, accepted] of [
        [{ healthy: true, version: "1.14.19" }, true],
        [{ healthy: true, version: "1.14.18" }, false],
        [{ healthy: true }, false],
        [{ healthy: true, version: "not-a-version" }, false],
        [{ healthy: false, version: "1.14.19" }, false],
      ] as const) {
        const client = {
          global: { health: () => Promise.resolve({ data }) },
        } as unknown as OpencodeClient;
        const result = yield* verifyOpenCodeServerVersion(client).pipe(Effect.result);
        if (accepted) {
          expect(result, JSON.stringify(data)).toEqual(Result.succeed("1.14.19"));
        } else {
          expect(Result.isFailure(result), JSON.stringify(data)).toBe(true);
          expect(Result.isFailure(result) ? result.failure : undefined).toBeInstanceOf(
            OpenCodeRuntimeError,
          );
        }
      }
    }),
);

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | if (CHILD_AGENT_EVENT_METHODS.has(method)) { → if (CHILD_AGENT_EVENT_METHODS.has(method) && method !== "error") {
it("PA7: A Codex child agent's lifecycle (turn start and end, thread status, usage, settings, model reroute, items, close, error) becomes agent events, its streaming chatter is dropped, and no child-owned thread lifecycle reaches the parent", () => {
  for (const method of [
    "turn/started",
    "turn/completed",
    "thread/status/changed",
    "thread/tokenUsage/updated",
    "rawResponse/completed",
    "thread/settings/updated",
    "model/rerouted",
    "item/started",
    "item/completed",
    "thread/closed",
    "error",
  ]) {
    expect(routeCodexChildNotification(method), method).toBe("agent-event");
  }
  for (const method of [
    "item/agentMessage/delta",
    "item/reasoning/textDelta",
    "item/commandExecution/outputDelta",
    "turn/plan/updated",
    "thread/name/updated",
  ]) {
    expect(routeCodexChildNotification(method), method).toBe("drop");
  }
  for (const method of [
    "thread/started",
    "thread/status/changed",
    "thread/archived",
    "thread/unarchived",
    "thread/closed",
    "thread/compacted",
    "thread/name/updated",
    "thread/tokenUsage/updated",
    "turn/started",
    "turn/completed",
    "turn/plan/updated",
    "item/plan/delta",
    "thread/settings/updated",
    "model/rerouted",
  ]) {
    expect(routeCodexChildNotification(method), method).not.toBe("parent");
  }
});

// witness: apps/server/src/provider/Layers/CodexAdapter.ts | .filter(([id, state]) => state === "superseded" && !listed.has(id)) → .filter(([id]) => !listed.has(id))
it("PA-WITHDRAWN: A Codex reply abandoned when Codex reconnected mid-reply is withdrawn at its turn's end once a later final answer completed with words and the turn completed; it is kept when only commentary or nothing with words came after, when the turn was stopped or failed, when it completed after all, when the turn lists it, and a message open without a reconnect is never withdrawn; breaks: the half-written reply stays above the real one as a finished reply", () => {
  const codex = (method: string, payload: Record<string, unknown>): ProviderEvent => {
    const item = payload.item as { readonly id: string } | undefined;
    const itemId = item?.id ?? (payload.itemId as string | undefined);
    return {
      id: EventId.make(`${method}:${itemId ?? ""}`),
      kind: "notification",
      provider: ProviderDriverKind.make("codex"),
      threadId: ThreadId.make("mate"),
      createdAt: "2026-12-13T09:00:00.000Z",
      method,
      turnId: TurnId.make("turn-1"),
      ...(itemId === undefined ? {} : { itemId: ProviderItemId.make(itemId) }),
      payload: { threadId: "codex-thread", turnId: "turn-1", ...payload },
    };
  };
  const message = (id: string, text = "", phase?: string) => ({
    type: "agentMessage",
    id,
    text,
    ...(phase === undefined ? {} : { phase }),
  });
  const started = (id: string) => codex("item/started", { startedAtMs: 1, item: message(id) });
  const delta = (id: string, words: string) =>
    codex("item/agentMessage/delta", { itemId: id, delta: words });
  const completed = (id: string, text: string, phase?: string) =>
    codex("item/completed", { completedAtMs: 2, item: message(id, text, phase) });
  const reconnecting = codex("error", {
    willRetry: true,
    error: { message: "Reconnecting... waiting for network" },
  });
  const turnEnd = (items: ReadonlyArray<object> = [], status = "completed") =>
    codex("turn/completed", { turn: { id: "turn-1", items, status } });
  const withdrawn = (events: ReadonlyArray<ProviderEvent>) => {
    const replies = makeCodexWithdrawnReplies();
    return events.flatMap((event) => replies(event));
  };
  const abandoned = [started("draft"), delta("draft", "The first half of a"), reconnecting];

  expect(
    withdrawn([
      ...abandoned,
      started("reply"),
      delta("reply", "The whole reply."),
      completed("reply", "The whole reply."),
      turnEnd(),
    ]),
  ).toEqual(["draft"]);
  expect(
    withdrawn([...abandoned, completed("reply", "The whole reply.", "final_answer"), turnEnd()]),
  ).toEqual(["draft"]);
  expect(withdrawn([...abandoned, started("reply"), completed("reply", " "), turnEnd()])).toEqual(
    [],
  );
  for (const status of ["interrupted", "failed"])
    expect(
      withdrawn([
        ...abandoned,
        completed("note", "Re-reading the logs.", "commentary"),
        turnEnd([], status),
      ]),
    ).toEqual([]);
  expect(
    withdrawn([...abandoned, completed("note", "Re-reading the logs.", "commentary"), turnEnd()]),
  ).toEqual([]);
  expect(
    withdrawn([...abandoned, completed("reply", "The whole reply."), turnEnd([], "interrupted")]),
  ).toEqual([]);
  expect(
    withdrawn([
      ...abandoned,
      completed("draft", "The first half of a reply."),
      completed("reply", "The whole reply."),
      turnEnd(),
    ]),
  ).toEqual([]);
  expect(
    withdrawn([
      ...abandoned,
      completed("reply", "The whole reply."),
      turnEnd([message("draft", "The first half of a")]),
    ]),
  ).toEqual([]);
  expect(
    withdrawn([
      started("draft"),
      delta("draft", "A message still open"),
      completed("reply", "The whole reply."),
      turnEnd(),
    ]),
  ).toEqual([]);
});

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | return "parent"; → return "drop";
it("PA8: A child notification the parent owns (`serverRequest/resolved`) or one the router does not know goes to the parent, never lost", () => {
  for (const method of [
    "serverRequest/resolved",
    "thread/somethingBrandNew",
    "account/rateLimits/updated",
  ]) {
    expect(routeCodexChildNotification(method), method).toBe("parent");
  }
});

// witness: apps/server/src/provider/workspaceSnapshots.ts | previous.version !== next.version || → false ||
it("PA9: A folder whose commands did not come is scanned again once its agent's install, version, enabled state, status, sign-in or machine commands change, and never on a change of usage or check time alone", () => {
  const previous: ServerProvider = {
    instanceId: ProviderInstanceId.make("claudeAgent"),
    driver: ProviderDriverKind.make("claudeAgent"),
    enabled: true,
    installed: true,
    version: "2.1.329",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-11-20T09:00:00.000Z",
    models: [],
    slashCommands: [{ name: "compact" }, { name: "review" }],
    skills: [],
    usageLimits: { checkedAt: "2026-11-20T09:00:00.000Z", windows: [] },
    workspaceSnapshots: [
      {
        cwd: "/var/www/pending",
        checkedAt: "2026-11-20T09:00:00.000Z",
        slashCommands: [{ name: "compact" }],
        slashCommandsPending: true,
        skills: [],
      },
      {
        cwd: "/var/www/complete",
        checkedAt: "2026-11-20T09:00:00.000Z",
        slashCommands: [{ name: "compact" }, { name: "deploy" }],
        skills: [],
      },
    ],
  };
  const agentChanges: ReadonlyArray<readonly [string, ServerProvider]> = [
    ["install", { ...previous, installed: false }],
    ["version", { ...previous, version: "2.1.330" }],
    ["enabled state", { ...previous, enabled: false }],
    ["status", { ...previous, status: "error" }],
    ["sign-in", { ...previous, auth: { status: "unauthenticated" } }],
    ["machine commands", { ...previous, slashCommands: [{ name: "compact" }, { name: "init" }] }],
  ];
  for (const [change, next] of agentChanges) {
    expect(pendingWorkspaceRescans(previous, next), change).toEqual(["/var/www/pending"]);
  }
  const quietChanges: ReadonlyArray<readonly [string, ServerProvider]> = [
    ["check time", { ...previous, checkedAt: "2026-11-20T09:05:00.000Z" }],
    [
      "usage",
      {
        ...previous,
        checkedAt: "2026-11-20T09:05:00.000Z",
        usageLimits: {
          checkedAt: "2026-11-20T09:05:00.000Z",
          windows: [{ id: "five_hour", kind: "session", label: "Session", usedPercent: 40 }],
        },
      },
    ],
  ];
  for (const [change, next] of quietChanges) {
    expect(pendingWorkspaceRescans(previous, next), change).toEqual([]);
  }
});

// witness: apps/server/src/provider/workspaceSnapshots.ts | return ask === "rescan" && kept.slashCommandsPending === true; → return kept.slashCommandsPending === true;
it("PA-KEPT: A client's ask for a folder's commands takes the kept answer, pending included, and scans only a folder never scanned; the server's rescan scans a pending folder again and a fresh ask scans any", () => {
  const pending = { slashCommandsPending: true };
  const complete = {};
  expect(workspaceScanWanted(undefined, "read")).toBe(true);
  expect(workspaceScanWanted(pending, "read")).toBe(false);
  expect(workspaceScanWanted(complete, "read")).toBe(false);
  expect(workspaceScanWanted(pending, "rescan")).toBe(true);
  expect(workspaceScanWanted(complete, "rescan")).toBe(false);
  expect(workspaceScanWanted(pending, "fresh")).toBe(true);
  expect(workspaceScanWanted(complete, "fresh")).toBe(true);
});

// witness: apps/server/src/provider/Layers/ClaudeProvider.ts | if (!folderThere) return { ...machineSnapshot, slashCommandsPending: false }; → if (false) return { ...machineSnapshot, slashCommandsPending: false };
it.effect(
  "PA-GONE: A folder that no longer exists gets the machine's Claude commands, settled, without starting Claude",
  () =>
    Effect.gen(function* () {
      const claudeSettings = yield* Schema.decodeEffect(ClaudeSettings)({});
      const machine: ServerProvider = {
        instanceId: ProviderInstanceId.make("claudeAgent"),
        driver: ProviderDriverKind.make("claudeAgent"),
        enabled: true,
        installed: true,
        version: "2.1.341",
        status: "ready",
        auth: { status: "authenticated" },
        checkedAt: "2026-12-11T09:00:00.000Z",
        models: [],
        slashCommands: [{ name: "compact" }, { name: "review" }],
        skills: [],
      };
      const answer = yield* probeClaudeWorkspaceSnapshot(
        claudeSettings,
        machine,
        "/var/www/a-service-folder-that-is-gone",
        {},
      );
      expect(answer.slashCommandsPending).toBe(false);
      expect(answer.slashCommands).toEqual(machine.slashCommands);
    }).pipe(Effect.provide(NodeServices.layer)),
);

const openCodeAnswer: ServerProvider = {
  instanceId: ProviderInstanceId.make("opencode"),
  driver: ProviderDriverKind.make("opencode"),
  enabled: true,
  installed: true,
  version: "1.14.19",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-11T09:00:00Z",
  models: [{ slug: "opencode/free", name: "Free", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
};
const openCodeUnreachable: ServerProvider = {
  ...openCodeAnswer,
  status: "error",
  auth: { status: "unknown" },
  models: [],
  inventory: "unreachable",
};

// witness: apps/server/src/provider/makeManagedServerProvider.ts |     yield* scheduleInventoryRetry(nextSnapshot); →     yield* Effect.void;
it.effect(
  "PA-REREAD: An agent whose model list could not be read is probed again on its own after a delay, and no more once a probe reads the list. Breaks: a timed-out read leaves the agent unpickable until the Mate restarts",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const probes = yield* Ref.make(0);
        const provider = yield* makeManagedServerProvider({
          resolveMaintenance: () => Effect.die("not read"),
          getSettings: Effect.succeed({}),
          streamSettings: Stream.never,
          haveSettingsChanged: () => false,
          initialSnapshot: () => Effect.succeed(openCodeUnreachable),
          checkProvider: Ref.updateAndGet(probes, (count) => count + 1).pipe(
            Effect.map((count) => (count === 1 ? openCodeUnreachable : openCodeAnswer)),
          ),
        });
        yield* provider.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        assert.equal(yield* Ref.get(probes), 1);

        yield* TestClock.adjust("15 seconds");
        assert.equal(yield* Ref.get(probes), 2);
        assert.deepStrictEqual((yield* provider.getSnapshot).models, openCodeAnswer.models);

        yield* TestClock.adjust("1 hour");
        assert.equal(yield* Ref.get(probes), 2);
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(Layer.provide(ServerSettingsService.layerTest())),
        ),
      ),
    ),
);

// witness: apps/server/src/provider/Layers/AntigravityProvider.ts | Stream.filter((state) => state.draft.version !== null || state.draft.status === "error"), → Stream.filter(() => true),
it.effect(
  "PA-AGYVERSION: A conversation's agy that starts while Antigravity's first health check is still out waits for the version it reads, so what depends on agy's release (loading the thread's tools up front, its log) is decided on that release, never on a version not yet read. Breaks: a session resumed right after a Mate restarts runs its whole life without its tools loaded up front",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const answer = yield* Deferred.make<void>();
        const provider = yield* makeAntigravityProvider(
          { enabled: true, binaryPath: "agy", customModels: [] },
          {
            stampIdentity: (draft) => Effect.succeed(draft as ServerProvider),
            probe: Deferred.await(answer).pipe(
              Effect.as({
                _tag: "Installed" as const,
                version: "1.5.30",
                auth: "authenticated" as const,
              }),
            ),
            fetchCatalog: Effect.void,
          },
        );
        const asked = yield* provider.checkedVersion.pipe(Effect.forkChild);
        // The check is still out well within the wait's bound.
        yield* TestClock.adjust("30 seconds");
        yield* Deferred.succeed(answer, undefined);
        assert.equal(yield* Fiber.join(asked), "1.5.30");
      }).pipe(
        Effect.provide(
          BackgroundPolicy.layer.pipe(Layer.provide(ServerSettingsService.layerTest())),
        ),
      ),
    ),
);

// witness: apps/server/src/provider/claude/ClaudeTokenUsage.ts | activeTokens: heldTokens, → activeTokens: postTokens,
it("PA-COMPACTED: Right after a Claude compaction the context counts what Claude Code holds, system prompt and tools included, never the summary alone, and counts nothing when that read failed", () => {
  // A manual compaction of a Haiku conversation set to 200k, Claude Code 2.1.346: Claude Code held
  // 18,018 tokens and its next request carried 20,614.
  const boundary = {
    type: "system",
    subtype: "compact_boundary",
    compact_metadata: { trigger: "manual", pre_tokens: 38_278, post_tokens: 5_363 },
  };
  expect(compactBoundaryTokenUsageSnapshot(boundary, 18_018, 200_000)).toMatchObject({
    usedTokens: 18_018,
    lastUsedTokens: 38_278,
    maxTokens: 200_000,
  });
  expect(compactBoundaryTokenUsageSnapshot(boundary, undefined, 200_000)).toBeUndefined();
});

/**
 * A Codex app-server over memory: what the client writes (`sent`, one message per line) and a
 * `send` that hands it one chunk of lines, the logins a session keeps over that client, and its
 * typed notifications drained as the runtime drains them.
 */
const codexLoginsOverMemory = Effect.gen(function* () {
  const input = yield* Queue.unbounded<Uint8Array, Cause.Done<void>>();
  const output = yield* Queue.unbounded<string>();
  const stdio = Stdio.make({
    args: Effect.succeed([]),
    stdin: Stream.fromQueue(input),
    stdout: () =>
      Sink.forEach((chunk: string | Uint8Array) =>
        Queue.offer(output, typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk)),
      ),
    stderr: () => Sink.drain,
  });
  const client = yield* CodexClient.make(stdio);
  const scope = yield* Scope.Scope;
  const logins = yield* makeCodexMcpLogins(client, scope);
  const sent: Array<{ readonly id?: number; readonly method?: string }> = [];
  const read = Effect.gen(function* () {
    for (const chunk of yield* Queue.clear(output)) {
      for (const line of chunk.split("\n")) if (line.trim() !== "") sent.push(JSON.parse(line));
    }
    return sent;
  });
  const send = (messages: ReadonlyArray<unknown>) =>
    Queue.offer(
      input,
      new TextEncoder().encode(
        `${messages.map((message) => JSON.stringify(message)).join("\n")}\n`,
      ),
    );
  const settle = Effect.gen(function* () {
    for (let turn = 0; turn < 40; turn += 1) yield* Effect.yieldNow;
  });
  return { client, logins, read, send, settle };
});

const loginParams = { name: "figma", threadId: "t", timeoutSecs: 600 };
/** A press's login, expected open at its address. */
const openLogin = <E>(start: Effect.Effect<CodexMcpLoginStart, E>) =>
  Effect.flatMap(start, (login) =>
    login.kind === "open" ? Effect.succeed(login) : Effect.die("the login had landed"),
  );
const loginAnswer = (id: number | undefined) => ({
  id,
  result: { authorizationUrl: "https://figma.example/oauth/authorize?state=s1" },
});
const delta = {
  method: "item/commandExecution/outputDelta",
  params: { delta: "building module 1234 of 5678 ...", itemId: "i", threadId: "t", turnId: "u" },
};

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | const login = pending.get(payload.name); → const login = pending.get(payload.threadId ?? payload.name);
it.effect(
  "PA-LOGINCHUNK: A Codex MCP sign-in ends on its server's login completion even when a crewmate's stream sends 40 more notifications after it in the same chunk; breaks: the card says the sign-in didn't finish while Codex holds the token",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { logins, read, send, settle } = yield* codexLoginsOverMemory;
        const pressed = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const request = (yield* read).find((message) => message.method === "mcpServer/oauth/login");
        yield* send([loginAnswer(request?.id)]);
        const { completed } = yield* Fiber.join(pressed);
        const ending = yield* Effect.forkChild(completed);
        yield* send([
          {
            method: "mcpServer/oauthLogin/completed",
            params: { name: "figma", success: true, threadId: "t" },
          },
          ...Array.from({ length: 40 }, () => delta),
        ]);
        yield* settle;
        expect(ending.pollUnsafe()?._tag).toBe("Success");
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | if (found !== undefined) return answer(params.name, found); → if (found === null) return answer(params.name, found);
it.effect(
  "PA-LOGINJOIN: A second Codex MCP sign-in press while that server's login is pending starts no second login and hears the first one's address and ending; breaks: the earlier login's timeout ends the newer one as failed",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { logins, read, send, settle } = yield* codexLoginsOverMemory;
        const first = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const second = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const requests = (yield* read).filter(
          (message) => message.method === "mcpServer/oauth/login",
        );
        yield* send(requests.map((request) => loginAnswer(request.id)));
        const answers = [yield* Fiber.join(first), yield* Fiber.join(second)];
        const endings = yield* Effect.forEach(answers, (answer) =>
          Effect.forkChild(answer.completed),
        );
        yield* send([
          {
            method: "mcpServer/oauthLogin/completed",
            params: { name: "figma", success: false, error: "timed out", threadId: "t" },
          },
        ]);
        yield* settle;
        expect([
          requests.length,
          answers.map((answer) => answer.authorizationUrl),
          endings.map((ending) => ending.pollUnsafe()?._tag),
        ]).toEqual([
          1,
          [loginAnswer(1).result.authorizationUrl, loginAnswer(1).result.authorizationUrl],
          ["Failure", "Failure"],
        ]);
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | (exit._tag === "Failure" ? drop(params.name, login) : Effect.void).pipe( → (Effect.void).pipe(
it.effect(
  "PA-LOGINHUNG: A Codex MCP login whose request Codex never answers fails its press after 15 seconds, and the next press starts a fresh login; breaks: one hung login leaves every later Sign in for that server failing for the session's life",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { logins, read, settle } = yield* codexLoginsOverMemory;
        const hung = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        yield* TestClock.adjust("15 seconds");
        yield* settle;
        const firstEnded = hung.pollUnsafe()?._tag;
        yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const requests = (yield* read).filter(
          (message) => message.method === "mcpServer/oauth/login",
        );
        expect([firstEnded, requests.length]).toEqual(["Failure", 2]);
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | login.landed = true; → void login;
it.effect(
  "PA-LOGINLANDED: A Codex MCP sign-in press while the landing of that server's login is being exchanged gets no address, starts no login and hears that login's ending; breaks: the press hands out the used-up address, or a fresh login takes the landed one's completion",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { logins, read, send, settle } = yield* codexLoginsOverMemory;
        const first = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const request = (yield* read).find((message) => message.method === "mcpServer/oauth/login");
        yield* send([loginAnswer(request?.id)]);
        const finishing = yield* Effect.forkChild((yield* Fiber.join(first)).completed);
        yield* settle;
        const again = yield* logins.login(loginParams);
        const heard = yield* Effect.forkChild(again.kind === "landed" ? again.ended : Effect.void);
        yield* settle;
        yield* send([
          {
            method: "mcpServer/oauthLogin/completed",
            params: { name: "figma", success: true, threadId: "t" },
          },
        ]);
        yield* settle;
        const requests = (yield* read).filter(
          (message) => message.method === "mcpServer/oauth/login",
        );
        expect([
          again.kind,
          requests.length,
          finishing.pollUnsafe()?._tag,
          heard.pollUnsafe()?._tag,
        ]).toEqual(["landed", 1, "Success", "Success"]);
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | return Deferred.await(login.ended).pipe(Effect.onInterrupt(() => drop(name, login))); → return Deferred.await(login.ended);
it.effect(
  "PA-LOGINGIVENUP: A Codex MCP sign-in whose finish stops waiting on its ending (the token exchange hangs past the landing's 45 seconds) is dropped, and the next press starts a fresh login; breaks: the login stays landed for the session's life and every later Sign in for that server fails",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { logins, read, send, settle } = yield* codexLoginsOverMemory;
        const first = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const request = (yield* read).find((message) => message.method === "mcpServer/oauth/login");
        yield* send([loginAnswer(request?.id)]);
        yield* Effect.forkChild(
          (yield* Fiber.join(first)).completed.pipe(Effect.timeout("45 seconds"), Effect.ignore),
        );
        yield* settle;
        yield* TestClock.adjust("45 seconds");
        yield* settle;
        const again = yield* Effect.forkChild(logins.login(loginParams));
        yield* settle;
        const requests = (yield* read).filter(
          (message) => message.method === "mcpServer/oauth/login",
        );
        yield* send([loginAnswer(requests.at(-1)?.id)]);
        yield* settle;
        const answered = again.pollUnsafe();
        expect([
          answered !== undefined && Exit.isSuccess(answered) ? answered.value.kind : answered,
          requests.length,
        ]).toEqual(["open", 2]);
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexMcpLogins.ts | const left = [...pending.values()]; → const left: Array<CodexMcpLogin> = [];
it.effect(
  "PA-LOGINSTOPPED: A Codex MCP sign-in whose session ends while its landing is being exchanged ends at once as failed, the agent stopped; breaks: the person's landing waits out the full 45 seconds for a session that is gone",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { client, read, send, settle } = yield* codexLoginsOverMemory;
        const session = yield* Scope.make();
        const logins = yield* makeCodexMcpLogins(client, session);
        const pressed = yield* Effect.forkChild(openLogin(logins.login(loginParams)));
        yield* settle;
        const request = (yield* read).find((message) => message.method === "mcpServer/oauth/login");
        yield* send([loginAnswer(request?.id)]);
        const finishing = yield* Effect.forkChild((yield* Fiber.join(pressed)).completed);
        yield* settle;
        yield* Scope.close(session, Exit.void);
        yield* settle;
        const ended = finishing.pollUnsafe();
        expect(
          ended === undefined || Exit.isSuccess(ended) ? ended?._tag : Cause.squash(ended.cause),
        ).toEqual(new Error("the agent stopped"));
      }),
    ),
);

const decodeDefaultClaudeSettings = Schema.decodeUnknownSync(ClaudeSettings);
// witness: apps/server/src/provider/Layers/ProviderInstanceRegistryLive.ts | const customModels = catalogOnly(live.entry, nextEntry) → const customModels = false && catalogOnly(live.entry, nextEntry)
it.effect(
  "PA-MODELLIST: A model-list edit in an agent's settings, its first custom model included, reaches the live instance, whose sessions go on, while a change to how its sessions run (its binary) still replaces the instance; breaks: adding a custom model stops every running session of that agent, crewmates included",
  () =>
    Effect.gen(function* () {
      const driverKind = ProviderDriverKind.make("claudeAgent");
      const instanceId = ProviderInstanceId.make("claudeAgent");
      let created = 0;
      const listed = yield* Queue.unbounded<ReadonlyArray<unknown>>();
      const driver: AnyProviderDriver = {
        driverKind,
        metadata: { displayName: "Claude" } as never,
        configSchema: ClaudeSettings,
        defaultConfig: () => decodeDefaultClaudeSettings({}),
        create: () =>
          Effect.sync(() => {
            created += 1;
            return {
              instanceId,
              driverKind,
              continuationIdentity: { driverKind, continuationKey: "claude" },
              displayName: undefined,
              enabled: true,
              snapshot: {
                getSnapshot: Effect.never,
                refresh: Effect.never,
                streamChanges: Stream.empty,
              } as never,
              adapter: { capabilities: {} } as never,
              setCustomModels: (customModels) =>
                Queue.offer(listed, customModels).pipe(Effect.asVoid),
            } satisfies ProviderInstance;
          }),
      };
      yield* Effect.gen(function* () {
        const mutator = yield* ProviderInstanceRegistryMutator;
        const reconcile = (config?: unknown) =>
          mutator.reconcile({
            [instanceId]: { driver: driverKind, ...(config === undefined ? {} : { config }) },
          });
        yield* reconcile();
        yield* reconcile({ customModels: ["my-model"] });
        yield* reconcile({ customModels: ["my-model", "other-model"] });
        expect(created).toBe(1);
        expect(yield* Queue.take(listed)).toEqual(["my-model"]);
        expect(yield* Queue.take(listed)).toEqual(["my-model", "other-model"]);

        yield* reconcile({ customModels: ["my-model"], binaryPath: "/opt/claude" });
        expect(created).toBe(2);
      }).pipe(
        Effect.provide(ProviderInstanceRegistryMutableLayer({ drivers: [driver], configMap: {} })),
      );
    }),
);
