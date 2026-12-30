import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { JobInfo, OpenCodeClient, SessionInboxItem } from "@opencode/client";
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
import * as PlatformError from "effect/PlatformError";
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
import { standingAnswer } from "../providerStatusCache.ts";
import { probeClaudeWorkspaceSnapshot } from "../Layers/ClaudeProvider.ts";
import {
  rateLimitIsUsageLimit,
  rateLimitRefusal,
  rateLimitRefusalIsUsageLimit,
  summariseOutcome,
} from "../claude/ClaudeFailures.ts";
import { compactBoundaryTokenUsageSnapshot } from "../claude/ClaudeTokenUsage.ts";
import { makeClaudeResumeCursor } from "../claude/ClaudeResumeCursor.ts";
import type { ClaudeAdapterKit, ClaudeSessionContext } from "../claude/ClaudeSessionState.ts";
import { makeClaudeSystemMessages } from "../claude/ClaudeSystemMessages.ts";

import * as CodexClient from "effect-codex-app-server/client";

import { makeCodexWithdrawnReplies } from "../Layers/CodexAdapter.ts";
import { codexCollabWords } from "../Layers/codexCollabWords.ts";
import { codexFailureWords } from "../Layers/codexFailureWords.ts";
import { codexModelEffort } from "../Layers/codexTurnEffort.ts";
import { codexStoppedMail } from "../Layers/codexStoppedMail.ts";
import codexMultiAgentWire from "../testFixtures/codexMultiAgentWire.json" with { type: "json" };
import {
  openCodeAsksEnding,
  openCodeExecutionFailure,
  openCodeRetryWords,
  openCodeSummariseFailure,
} from "../Layers/OpenCodeAdapter.ts";
import { antigravityTurnPrompt } from "../acp/AntigravityAcpSupport.ts";
import { makeCodexCompactedSize, makeCodexCompaction } from "../Layers/codexCompaction.ts";
import { makeCodexMcpLogins, type CodexMcpLoginStart } from "../Layers/codexMcpLogins.ts";
import {
  codexProcessEnd,
  describeMcpElicitation,
  toMcpElicitationResponse,
  routeCodexChildNotification,
} from "../Layers/CodexSessionRuntime.ts";
import { makeManagedServerProvider } from "../makeManagedServerProvider.ts";
import {
  buildOpenCodePermissionRules,
  OPENCODE_APPROVAL_OPTIONS,
  OpenCodeRuntimeError,
  openCodeToolEnd,
  toOpenCodePermissionReply,
  verifyOpenCodeServerVersion,
} from "../opencodeRuntime.ts";
import {
  CLAUDE_PRE_APPROVED_TOOLS,
  CLAUDE_SETTING_SOURCES,
  localSettingsWithoutAllow,
} from "../claude/ClaudePermissions.ts";
import { pendingWorkspaceRescans, workspaceScanWanted } from "../workspaceSnapshots.ts";
import {
  openCodeBackgroundResult,
  openCodeJobTask,
  openCodeRunIsTurn,
  openCodeStoppedWord,
} from "../opencodeJobs.ts";
import { ProviderInstanceRegistryMutableLayer } from "../Layers/ProviderInstanceRegistryLive.ts";
import type { AnyProviderDriver, ProviderInstance } from "../ProviderDriver.ts";
import { ProviderInstanceRegistryMutator } from "../Services/ProviderInstanceRegistryMutator.ts";

function actionFor(
  runtimeMode: Parameters<typeof buildOpenCodePermissionRules>[0],
  action: string,
  target = "*",
) {
  // OpenCode uses the last matching rule. Its wildcards, in an action's
  // name as in its resource, match directory separators.
  const matches = (wildcard: string, value: string) =>
    new RegExp(`^${RegExpUtils.escape(wildcard).replaceAll("\\*", ".*")}$`, "s").test(value);
  return buildOpenCodePermissionRules(runtimeMode).findLast(
    (rule) => matches(rule.action, action) && matches(rule.resource, target),
  )?.effect;
}

const supervisedModes = ["approval-required", "auto-accept-edits", "auto"] as const;

// witness: apps/server/src/provider/opencodeRuntime.ts | rule("read", "*.env.*", "ask"), → rule("read", "*.env.*", "allow"),
it("PA1: Under supervised, auto-accept-edits and auto, OpenCode reads, searches, loads skills and asks its questions in the workspace without asking, asks before reading an env file but not its example, and asks before a command, a web fetch or search, an outside directory, a subagent or an unknown tool", () => {
  for (const runtimeMode of supervisedModes) {
    for (const action of ["read", "glob", "grep", "skill", "question"]) {
      expect(actionFor(runtimeMode, action, "src/index.ts"), action).toBe("allow");
    }
    for (const target of [".env", ".env.local", "config/service.env", "config/service.env.local"]) {
      expect(actionFor(runtimeMode, "read", target), target).toBe("ask");
    }
    for (const target of [".env.example", "config/service.env.example"]) {
      expect(actionFor(runtimeMode, "read", target), target).toBe("allow");
    }
    for (const action of [
      "shell",
      "webfetch",
      "websearch",
      "external_directory",
      "subagent",
      "custom_tool",
    ]) {
      expect(actionFor(runtimeMode, action), action).toBe("ask");
    }
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | const editEffect = runtimeMode === "auto-accept-edits" ? "allow" : "ask"; → const editEffect = runtimeMode === "approval-required" ? "ask" : "allow";
it("PA2: OpenCode pre-approves edits only under auto-accept-edits, keeps asking under supervised and auto (it has no reviewer), and allows everything, outside directories included, only under full access", () => {
  expect(actionFor("auto-accept-edits", "edit")).toBe("allow");
  expect(actionFor("approval-required", "edit")).toBe("ask");
  expect(actionFor("auto", "edit")).toBe("ask");
  for (const action of ["edit", "shell", "external_directory", "custom_tool"]) {
    expect(actionFor("full-access", action), action).toBe("allow");
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | ...[...ZCP_READ_ONLY_TOOLS].map((tool) => rule(`zerops_${tool}`, "*", "allow")), → rule("zerops_*", "*", "allow"),
it("PA3: In every supervised mode OpenCode runs zcp's reading tools without asking and asks before a zcp tool that changes the project (deploy, env, import, manage, delete), as before any other action", () => {
  for (const runtimeMode of supervisedModes) {
    for (const tool of [
      "zerops_discover",
      "zerops_logs",
      "zerops_knowledge",
      "zerops_events",
      "zerops_check_log",
      "zerops_board_list",
      "zerops_org_services",
    ]) {
      expect(actionFor(runtimeMode, `zerops_${tool}`), `${runtimeMode} ${tool}`).toBe("allow");
    }
    for (const tool of [
      "zerops_deploy",
      "zerops_deploy_batch",
      "zerops_env",
      "zerops_import",
      "zerops_manage",
      "zerops_delete",
      "zerops_workflow",
    ]) {
      expect(actionFor(runtimeMode, `zerops_${tool}`), `${runtimeMode} ${tool}`).toBe("ask");
    }
    expect(actionFor(runtimeMode, "zeropsish_tool"), runtimeMode).toBe("ask");
  }
  expect(actionFor("full-access", "zerops_zerops_delete")).toBe("allow");
});

// witness: apps/server/src/provider/claude/ClaudePermissions.ts | "project", → "project", "local",
it("PA-CLAUDEZCP: Claude reads no local settings, where zcp allows all its tools, and runs only zcp's reading tools unasked, so a supervised session asks before a zcp tool that changes the project", () => {
  expect(CLAUDE_SETTING_SOURCES).not.toContain("local");
  for (const tool of ["zerops_discover", "zerops_logs", "zerops_knowledge"]) {
    expect(CLAUDE_PRE_APPROVED_TOOLS).toContain(`mcp__zerops__${tool}`);
  }
  for (const tool of [
    "zerops_deploy",
    "zerops_env",
    "zerops_import",
    "zerops_manage",
    "zerops_delete",
  ]) {
    expect(CLAUDE_PRE_APPROVED_TOOLS).not.toContain(`mcp__zerops__${tool}`);
  }
});

// witness: apps/server/src/provider/claude/ClaudePermissions.ts | Object.entries(rules).filter(([key]) => key !== "allow" && key !== "defaultMode"), → Object.entries(rules).filter(([key]) => key !== "defaultMode"),
it("PA-CLAUDELOCAL: A session keeps the workspace's local settings but their allow rules and mode, so a person's deny, ask and skill switches hold while zcp's allow of all its tools does not", () => {
  expect(
    localSettingsWithoutAllow(
      JSON.stringify({
        permissions: {
          allow: ["mcp__zerops__*"],
          deny: ["Bash(rm:*)"],
          ask: ["WebFetch"],
          defaultMode: "bypassPermissions",
        },
        skillOverrides: { review: "off" },
      }),
    ),
  ).toEqual({
    permissions: { deny: ["Bash(rm:*)"], ask: ["WebFetch"] },
    skillOverrides: { review: "off" },
  });
  expect(localSettingsWithoutAllow(JSON.stringify({ permissions: { allow: ["Bash"] } }))).toEqual(
    {},
  );
  expect(localSettingsWithoutAllow(undefined)).toEqual({});
  expect(localSettingsWithoutAllow("{not json")).toEqual({});
  expect(localSettingsWithoutAllow("[1]")).toEqual({});
});

// witness: apps/server/src/provider/opencodeRuntime.ts | decision: "acceptAlways", → decision: "acceptForSession",
it("PA4: OpenCode's answer that holds for the workspace is offered as one that always holds, with what it reaches, and only that one reaches OpenCode as always; an answer for the session reaches it as once; breaks: a person allows for this session what OpenCode then runs in every other conversation of the workspace", () => {
  const wide = OPENCODE_APPROVAL_OPTIONS.filter(
    ({ decision }) => toOpenCodePermissionReply(decision) === "always",
  );
  expect(wide).toMatchObject([
    { decision: "acceptAlways", label: expect.stringContaining("workspace") },
  ]);
  expect(wide[0]?.warning).toContain("other OpenCode sessions");
  for (const [decision, reply] of [
    ["accept", "once"],
    ["acceptForSession", "once"],
    ["acceptAlways", "always"],
    ["decline", "reject"],
    ["cancel", "reject"],
  ] as const) {
    expect(toOpenCodePermissionReply(decision), decision).toBe(reply);
  }
});

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | return mcpElicitationPersistenceDecision(said) === decision && said.length <= 80 → return said !== ""
it("PA-FORMSCOPE: A choice an app's form offers through Codex keeps the form's words only where they say the scope it grants, else it says that scope; breaks: a grant that always holds is offered in words that say this session", () => {
  const labels = (title: string) =>
    describeMcpElicitation({
      mode: "form",
      message: "Allow it?",
      serverName: "browser",
      threadId: "t1",
      requestedSchema: { type: "object", properties: { persist: { type: "boolean", title } } },
    } as never).options.find(({ decision }) => decision === "acceptAlways")?.label;
  expect(labels("Always allow this site")).toBe("Always allow this site");
  expect(labels("Remember for this session")).toBe("Always allow");
  expect(labels("Remember")).toBe("Always allow");
});

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | if (chosen === undefined && isMcpElicitationChoiceField(field)) continue; → void 0;
it("PA-FORMTABLE: A button on an app's form answers only what it says: free text, numbers and a plain yes or no go as the form set them, another choice is left out, and a form that needs one is not offered that button; breaks: Approve, or a grant for this site, also grants every site by a choice nobody was shown", () => {
  const scope = {
    type: "string",
    oneOf: [
      { const: "once", title: "Allow once" },
      { const: "always_this_site", title: "Always allow this site" },
    ],
  };
  const plain = {
    note: { type: "string", default: "From Mate" },
    minutes: { type: "integer", default: 5 },
    notify: { type: "boolean", default: true },
  };
  const others = {
    "said to stand": {
      type: "string",
      enum: ["none", "session_all_sites"],
      default: "session_all_sites",
    },
    "said in no word known": { type: "string", enum: ["none", "all_sites"], default: "all_sites" },
    "said as an allowance": { type: "string", enum: ["none", "allow_all_sites"] },
    "said in its title": {
      type: "string",
      oneOf: [{ const: "all", title: "Allow all sites this session" }],
      default: "all",
    },
    "of several": {
      type: "array",
      items: { anyOf: [{ const: "all_sites", title: "Allow all sites this session" }] },
      default: ["all_sites"],
    },
    "of several, already taken": { type: "array", items: {}, default: [] },
  };
  const form = (properties: unknown, required: ReadonlyArray<string> = [], _meta?: unknown) =>
    ({
      mode: "form",
      message: "Allow it?",
      serverName: "browser",
      threadId: "t1",
      ...(_meta === undefined ? {} : { _meta }),
      requestedSchema: { type: "object", properties, required },
    }) as never;
  const button = (payload: never, decision: string) =>
    describeMcpElicitation(payload).options.find((option) => option.decision === decision)?.label;
  const sent = (content: unknown) => ({ action: "accept", content });
  const standing = "acceptAlways";

  const alone = form({ scope }, ["scope"]);
  expect(button(alone, standing)).toBe("Always allow this site");
  expect(toMcpElicitationResponse(alone, standing)).toEqual(sent({ scope: "always_this_site" }));
  expect(toMcpElicitationResponse(alone, "accept")).toEqual(sent({ scope: "once" }));

  const defaults = { note: "From Mate", minutes: 5, notify: true };
  const beside = form({ scope, ...plain }, ["scope", "note"]);
  expect(button(beside, standing)).toBe("Always allow this site");
  expect(toMcpElicitationResponse(beside, standing)).toEqual(
    sent({ scope: "always_this_site", ...defaults }),
  );
  expect(toMcpElicitationResponse(beside, "accept")).toEqual(sent({ scope: "once", ...defaults }));

  for (const [name, reach] of Object.entries(others)) {
    const optional = form({ scope, reach }, ["scope"]);
    expect(button(optional, standing), name).toBe("Always allow this site");
    expect(toMcpElicitationResponse(optional, standing), name).toEqual(
      sent({ scope: "always_this_site" }),
    );
    expect(toMcpElicitationResponse(optional, "accept"), name).toEqual(sent({ scope: "once" }));
    const required = form({ scope, reach }, ["scope", "reach"]);
    expect(button(required, standing), name).toBeUndefined();
    expect(toMcpElicitationResponse(required, standing), name).toEqual({ action: "decline" });
    expect(toMcpElicitationResponse(required, "accept"), name).toEqual({ action: "decline" });
  }

  const several = (first: string, required: ReadonlyArray<string>) =>
    form(
      {
        scope: {
          type: "string",
          oneOf: [
            { const: first },
            { const: "always_all_sites", title: "Always allow all sites" },
            { const: "always_this_site", title: "Always allow this site" },
          ],
        },
      },
      required,
    );
  for (const required of [["scope"], []]) {
    const once = several("allow_once", required);
    expect(button(once, standing)).toBeUndefined();
    expect(toMcpElicitationResponse(once, standing)).toEqual({ action: "decline" });
    expect(toMcpElicitationResponse(once, "accept")).toEqual(sent({ scope: "allow_once" }));
    const unsaid = several("allow", required);
    expect(button(unsaid, standing)).toBeUndefined();
    expect(toMcpElicitationResponse(unsaid, "accept")).toEqual(
      required.length > 0 ? { action: "decline" } : sent({}),
    );
  }
  const inTwoFields = form({ scope, always_all_sites: { type: "boolean" } });
  expect(button(inTwoFields, standing)).toBeUndefined();

  // Offered for the whole answer too, the form's words for one site would say too little.
  const whole = form({ scope }, ["scope"], { persist: "always" });
  expect(button(whole, standing)).toBe("Always allow");
  expect(toMcpElicitationResponse(whole, standing)).toMatchObject({ _meta: { persist: "always" } });
});

// witness: apps/server/src/provider/opencodeRuntime.ts | if (compareSemverVersions(version, MINIMUM_OPENCODE_VERSION) < 0) { → if (compareSemverVersions(version, MINIMUM_OPENCODE_VERSION) <= 0) {
it.effect(
  "PA6: Mate accepts an OpenCode server at v2.6.0 and refuses one below it, OpenCode 1 among them, or one whose version is not a version",
  () =>
    Effect.gen(function* () {
      for (const [version, accepted] of [
        ["2.6.0", true],
        ["2.5.9", false],
        ["1.14.19", false],
        ["not-a-version", false],
      ] as const) {
        const client = {
          server: { info: () => Promise.resolve({ version }) },
        } as unknown as OpenCodeClient;
        const result = yield* verifyOpenCodeServerVersion(client).pipe(Effect.result);
        if (accepted) {
          expect(result, version).toEqual(Result.succeed(version));
        } else {
          expect(Result.isFailure(result), version).toBe(true);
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

// witness: apps/server/src/provider/Layers/codexCollabWords.ts | return count === 1 ? "Waiting for a subagent" : `Waiting for ${String(count)} subagents`; → return "Waiting for its subagents";
it("PA-COLLAB-WORDS: A Codex call to its subagents says what it does with them in a person's words, a wait the count it waits on, and never Codex's tool name; breaks: the working card reads \"Using collab agent tool call\" or says it waits for its subagents when it waits on three", () => {
  const recorded = codexMultiAgentWire.notifications.flatMap((notification) => {
    const item = (notification.params as { readonly item?: { readonly type?: string } }).item;
    return item?.type === "collabAgentToolCall"
      ? [item as unknown as Parameters<typeof codexCollabWords>[0]]
      : [];
  });
  expect(recorded.map(codexCollabWords)).toEqual([
    "Waiting for its subagents",
    "Waiting for its subagents",
  ]);
  const said = (tool: string, receivers: number) =>
    codexCollabWords({
      tool,
      receiverThreadIds: Array.from({ length: receivers }, (_, index) => `t${String(index)}`),
    });
  expect(said("wait", 3)).toBe("Waiting for 3 subagents");
  expect(said("wait", 1)).toBe("Waiting for a subagent");
  expect(said("spawnAgent", 1)).toBe("Starting a subagent");
  expect(said("sendInput", 1)).toBe("Writing to a subagent");
  expect(said("closeAgent", 1)).toBe("Closing a subagent");
  expect(said("someNewTool", 0)).toBe("Working with its subagents");
});

// witness: apps/server/src/provider/Layers/codexStoppedMail.ts | : [...agents].findLast((agent) => agent.agentPath === recipient)?.agentThreadId; → : [...agents].find((agent) => agent.agentPath === recipient)?.agentThreadId;
it("PA-STOPPEDMAIL: Codex's word that a person stopped a subagent goes from that subagent to the agent that started it, the Mate or a subagent of its own, to the latest of a name that was used twice, and to nobody for a subagent of Codex's older kind; breaks: the Mate waits on for a subagent the person stopped, then finishes its work itself, or another subagent hears of a stop that is not its own", () => {
  const agents = [
    { agentThreadId: "t-glaze-1", agentPath: "/root/glaze" },
    { agentThreadId: "t-glaze-2", agentPath: "/root/glaze" },
    { agentThreadId: "t-ash", agentPath: "/root/glaze/ash" },
    { agentThreadId: "t-old", agentPath: undefined },
  ];
  const mailOf = (stopped: (typeof agents)[number]) => codexStoppedMail(stopped, agents, "t-root");
  expect(mailOf(agents[1]!)).toMatchObject({
    threadId: "t-root",
    items: [{ type: "agent_message", author: "/root/glaze", recipient: "/root" }],
  });
  expect(mailOf(agents[2]!)).toMatchObject({
    threadId: "t-glaze-2",
    items: [{ type: "agent_message", author: "/root/glaze/ash", recipient: "/root/glaze" }],
  });
  expect(mailOf(agents[3]!)).toBeNull();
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

/** What a Mate's new run says of OpenCode before its first check answers. */
const openCodePending: ServerProvider = {
  ...openCodeAnswer,
  installed: false,
  version: null,
  status: "warning",
  auth: { status: "unknown" },
  models: [],
  inventory: "pending",
};

// witness: apps/server/src/provider/providerStatusCache.ts | !provider.installed && provider.inventory !== undefined; → provider.inventory !== undefined;
it("PA-STANDS: While an agent's check runs, its last answer stands as answered, one an older Mate saved marked as pending included, and an agent no check ever answered stays pending; breaks: after a restart an agent that needs no new check reads Checking for good beside the time of its last check", () => {
  const during = (last: ServerProvider) => {
    const { inventory, installed, version, checkedAt } = standingAnswer(last, openCodePending);
    return { inventory, installed, version, checkedAt };
  };
  const { installed, version, checkedAt } = openCodeAnswer;
  const answered = { inventory: undefined, installed, version, checkedAt };
  expect([
    during(openCodeAnswer),
    during({ ...openCodeAnswer, inventory: "pending" }),
    during(openCodePending).inventory,
  ]).toEqual([answered, answered, "pending"]);
});

// witness: apps/server/src/provider/providerStatusCache.ts | : { usageLimits: input.cachedProvider.usageLimits }), → : {}),
it("PA-KEPTUSAGE: The answer kept over a restart keeps what the agent's plan had used; breaks: until that agent's next turn ends a crew works past the usage it was told to stop at, and the person sees no usage", () => {
  const usageLimits: ServerProvider["usageLimits"] = {
    checkedAt: "2026-12-22T05:00:00.000Z",
    windows: [{ id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 80 }],
  };
  expect(standingAnswer({ ...openCodeAnswer, usageLimits }, openCodePending).usageLimits).toEqual(
    usageLimits,
  );
});

// witness: apps/server/src/provider/makeManagedServerProvider.ts | (Cause.hasInterruptsOnly(cause) ? Effect.void : endBrokenCheck()) → (Cause.hasInterruptsOnly(cause) ? Effect.void : finishProbe("failed"))
it.effect(
  "PA-BROKENCHECK: A first check that breaks off without an answer ends as failed and is made again on its own; breaks: the agent reads Checking until someone restarts its Mate",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const probes = yield* Ref.make(0);
        const provider = yield* makeManagedServerProvider({
          resolveMaintenance: () => Effect.die("not read"),
          getSettings: Effect.succeed({}),
          streamSettings: Stream.never,
          haveSettingsChanged: () => false,
          initialSnapshot: () => Effect.succeed(openCodePending),
          checkProvider: Ref.updateAndGet(probes, (count) => count + 1).pipe(
            Effect.flatMap((count) =>
              count === 1 ? Effect.die("broke off") : Effect.succeed(openCodeAnswer),
            ),
          ),
        });
        yield* provider.probeChanges.pipe(
          Stream.filter((state) => state !== "pending"),
          Stream.runHead,
        );
        yield* TestClock.adjust("1 second");
        assert.equal((yield* provider.getSnapshot).inventory, "unreachable");

        yield* TestClock.adjust("15 seconds");
        assert.deepStrictEqual((yield* provider.getSnapshot).models, openCodeAnswer.models);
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
          { enabled: true, binaryPath: "agy" },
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

// witness: apps/server/src/provider/claude/ClaudeSystemMessages.ts | context.instructions = context.processInstructions; → context.instructions = undefined;
it.effect(
  "PA-COMPACTEDINSTRUCTIONS: After a Claude compaction a session holds the instructions its process runs with, whatever it held before; breaks: the next message carries the whole instructions again, said to have changed, though none did",
  () =>
    Effect.gen(function* () {
      const kit = {
        nowIso: Effect.succeed("2026-12-24T00:00:00.000Z"),
        makeEventStamp: () =>
          Effect.succeed({
            eventId: EventId.make("event"),
            createdAt: "2026-12-24T00:00:00.000Z",
          }),
        offerRuntimeEvent: () => Effect.void,
      } as unknown as ClaudeAdapterKit;
      const messages = makeClaudeSystemMessages(
        kit,
        {
          resumeCursor: makeClaudeResumeCursor(kit),
          runtimeEmit: { emitThreadTokenUsage: () => Effect.void },
          toolCalls: {},
          messages: {},
        } as unknown as Parameters<typeof makeClaudeSystemMessages>[1],
        undefined,
      );
      const context = {
        session: { threadId: ThreadId.make("thread") },
        instructions: "a reminder's",
        processInstructions: "the process's",
        turnStartMessageIds: [],
        query: { getContextUsage: () => Promise.resolve({ totalTokens: 18_018 }) },
      } as unknown as ClaudeSessionContext;
      yield* messages.handleSystemMessage(context, {
        type: "system",
        subtype: "compact_boundary",
        compact_metadata: { trigger: "auto", pre_tokens: 38_278 },
      } as unknown as SDKMessage);
      expect(context.instructions).toBe("the process's");
      expect(context.session.resumeCursor).toMatchObject({ instructions: "the process's" });
    }),
);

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

// witness: apps/server/src/provider/Layers/ProviderInstanceRegistryLive.ts | if (again(instanceId)) { → if (false) {
it.effect(
  "PA-REBUILD: An instance asked to be built again is, once and with its unchanged settings, while the others live on; breaks: an agent keeps the token it was started with after the project's token was taken from it",
  () =>
    Effect.gen(function* () {
      const driverKind = ProviderDriverKind.make("claudeAgent");
      const created: Array<string> = [];
      const ended: Array<string> = [];
      const driver: AnyProviderDriver = {
        driverKind,
        metadata: { displayName: "Claude" } as never,
        configSchema: ClaudeSettings,
        defaultConfig: () => decodeDefaultClaudeSettings({}),
        create: ({ instanceId, environment }) =>
          Effect.gen(function* () {
            created.push(`${instanceId}:${environment.map(({ value }) => value).join()}`);
            yield* Effect.addFinalizer(() => Effect.sync(() => ended.push(instanceId)));
            return {
              instanceId,
              driverKind,
              continuationIdentity: { driverKind, continuationKey: instanceId },
              displayName: undefined,
              enabled: true,
              snapshot: {
                getSnapshot: Effect.never,
                refresh: Effect.never,
                streamChanges: Stream.empty,
              } as never,
              adapter: { capabilities: {} } as never,
              setCustomModels: () => Effect.void,
            } satisfies ProviderInstance;
          }),
      };
      yield* Effect.gen(function* () {
        const mutator = yield* ProviderInstanceRegistryMutator;
        yield* mutator.reconcile({
          [ProviderInstanceId.make("claudeAgent")]: {
            driver: driverKind,
            environment: [{ name: "REGION", value: "eu", sensitive: false }],
          },
          [ProviderInstanceId.make("claudeAgent-evas")]: { driver: driverKind },
        });
        created.length = 0;
        yield* mutator.rebuild((id) => id === "claudeAgent");
        expect(created).toEqual(["claudeAgent:eu"]);
        expect(ended).toEqual(["claudeAgent"]);
      }).pipe(
        Effect.provide(ProviderInstanceRegistryMutableLayer({ drivers: [driver], configMap: {} })),
      );
    }),
);

// witness: apps/server/src/provider/opencodeJobs.ts | cancelled: "stopped", → cancelled: "completed",
it("PA-OCJOBS: An OpenCode job is told once as it starts and once as it ends: a subagent as a helper and any other job as background work, a failed one as failed and a cancelled one as stopped, with what it returned as its report, and a job a subagent's session runs as that subagent's; breaks: a cancelled job, which sends no result, reads as finished and waits for a turn to take a result that never comes", () => {
  const time = { started: 1 };
  const shell = (status: JobInfo["status"], sessionID = "ses_own"): JobInfo => ({
    kind: "shell",
    id: "sh_1",
    sessionID,
    status,
    title: "sleep 9; echo DONE",
    time,
    shellID: "sh_1",
    command: "sleep 9; echo DONE",
  });
  const subagent: JobInfo = {
    kind: "subagent",
    id: "ses_child",
    sessionID: "ses_own",
    status: "running",
    title: "Check the build",
    time,
    childSessionID: "ses_child",
    agent: "General",
    description: "Check the build",
  };
  const own = { running: false, child: false };
  const rows: ReadonlyArray<[JobInfo, Parameters<typeof openCodeJobTask>[1], object | undefined]> =
    [
      [
        shell("running"),
        { ...own, call: "call_1" },
        {
          type: "task.started",
          payload: {
            taskId: "sh_1",
            taskType: "shell",
            agentKind: "background",
            description: "sleep 9; echo DONE",
            toolUseId: "call_1",
          },
        },
      ],
      [shell("running"), { ...own, running: true }, undefined],
      [
        subagent,
        own,
        {
          type: "task.started",
          payload: { taskId: "ses_child", agentKind: "agent", description: "Check the build" },
        },
      ],
      [
        shell("running", "ses_child"),
        { running: false, child: true },
        { type: "task.started", payload: { agentKind: "background", agentId: "ses_child" } },
      ],
      [
        shell("completed"),
        { ...own, running: true, result: "DONE" },
        { type: "task.completed", payload: { status: "completed", summary: "DONE" } },
      ],
      [
        shell("error"),
        { ...own, running: true },
        { type: "task.completed", payload: { status: "failed" } },
      ],
      [
        shell("cancelled"),
        { ...own, running: true },
        { type: "task.completed", payload: { status: "stopped" } },
      ],
      [shell("completed"), own, undefined],
    ];
  for (const [job, seen, told] of rows) {
    const task = openCodeJobTask(job, seen);
    if (told === undefined) expect(task, JSON.stringify([job.status, seen])).toBeUndefined();
    else expect(task, JSON.stringify([job.status, seen])).toMatchObject(told);
  }
});

// witness: apps/server/src/provider/opencodeRuntime.ts | return (typeof exit === "number" && exit !== 0) || typeof signal === "string" || killed === true → return typeof signal === "string" || killed === true
it("PA-OCEXIT: An OpenCode shell that exited non-zero, or that a signal ended, ends failed by the exit its result names, and one that exited 0, a tool that names no exit or a shell still running in the background ends completed; breaks: a command that exited 1 reads as done", () => {
  const ends = [
    { truncated: false, exit: 1 },
    { truncated: false, signal: "SIGTERM", timeout: true },
    { truncated: false, exit: 0 },
    { status: "running", shellID: "sh_1" },
    undefined,
  ].map(openCodeToolEnd);
  expect(ends).toEqual(["failed", "failed", "completed", "completed", "completed"]);
});

// witness: apps/server/src/provider/opencodeJobs.ts | const job = metadata?.jobID ?? metadata?.childID; → const job = metadata?.jobID;
it("PA-OCRESULT: A finished job's result in OpenCode's inbox is read as the job it names, a shell by its job id and a subagent by its session, and as what the job returned without OpenCode's wrapper; a message is no result; breaks: a subagent's work ends with no report of what it said", () => {
  const synthetic = (text: string, metadata: Record<string, string>): SessionInboxItem => ({
    type: "synthetic",
    delivery: "steer",
    payload: { text, metadata },
  });
  expect(
    openCodeBackgroundResult(
      synthetic(
        '<background-result kind="shell" id="sh_1" state="completed" command="echo DONE">\nDONE\n\n</background-result>',
        { source: "shell", shellID: "sh_1", jobID: "sh_1" },
      ),
    ),
  ).toEqual({ job: "sh_1", text: "DONE" });
  expect(
    openCodeBackgroundResult(
      synthetic(
        '<background-result kind="subagent" sessionID="ses_child" state="completed">\nCHILD-OK\n</background-result>',
        { source: "subagent", childID: "ses_child" },
      ),
    ),
  ).toEqual({ job: "ses_child", text: "CHILD-OK" });
  expect(
    openCodeBackgroundResult({ type: "user", delivery: "steer", payload: { text: "hi" } }),
  ).toBeUndefined();
});

// witness: apps/server/src/provider/opencodeJobs.ts | resume: false, → resume: true,
it("PA-STOPPEDWORD: The word that a person stopped an OpenCode subagent goes to the session that started it, names that subagent, and starts no run of its own, so the agent reads it with OpenCode's report of the cancel; breaks: the agent acts on the bare word that it was cancelled and draws the stopped page itself, or the stopped subagent is the one told and works on", () => {
  const word = openCodeStoppedWord({
    id: "ses_ash",
    kind: "subagent",
    sessionID: "ses_mate",
    title: "Ash",
  });
  expect(word).toMatchObject({ sessionID: "ses_mate", delivery: "steer", resume: false });
  expect(word.text).toContain("“Ash” (ses_ash)");
});

// witness: apps/server/src/provider/opencodeJobs.ts | return kinds.length === 0 || kinds.some((kind) => kind !== "compaction"); → return kinds.length === 0 || kinds.every((kind) => kind !== "compaction");
it("PA-OCOWNRUN: A run OpenCode starts with no turn of Mate's open is the agent's own turn whenever anything but a compaction waits for it, a finished job's result beside a compaction included; a compaction alone, Mate's own between turns, opens none; breaks: the reply to a job's result that came in with a compaction is dropped", () => {
  const rows: ReadonlyArray<[ReadonlyArray<SessionInboxItem["type"]>, boolean]> = [
    [["synthetic"], true],
    [["user"], true],
    [[], true],
    [["compaction"], false],
    [["compaction", "synthetic"], true],
  ];
  for (const [waiting, turn] of rows) expect(openCodeRunIsTurn(waiting), waiting.join()).toBe(turn);
});

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | if (error.type === "provider.auth" && keyProvider !== undefined) → if (error.type === "provider.quota" && keyProvider !== undefined)
it("PA-OCKEYREFUSED: A run its provider refused for its API key says whose key was refused and who replaces it where: the organization's by an Owner or Admin in Settings › Automation on an automated Mate, the Mate's own on another; an error of a provider with no key keeps its words; breaks: the conversation says Couldn't authenticate. Reason: Unable authenticate, and nobody learns the key needs replacing (2026-12-21)", () => {
  const refused = {
    type: "provider.auth",
    message: "Couldn't authenticate. Reason: Unable authenticate",
    status: 401,
  } as const;
  const said = (model: string, automated: boolean) =>
    openCodeExecutionFailure(refused, model, automated).message;
  expect(said("nebius/zai-org/GLM-5.3", true)).toBe(
    "Nebius Token Factory refused your organization's API key. An Owner or Admin replaces it in Settings › Automation.",
  );
  expect(said("nebius/zai-org/GLM-5.3", false)).toContain("refused this Mate's API key");
  expect(said("opencode/free", true)).toBe(refused.message);
});

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | (stopped === undefined || within(ask.sessionID)) && → (stopped === undefined || !within(ask.sessionID)) &&
it("PA-OCHELPERASKS: An OpenCode helper that stops closes the asks of its own sessions, its subagents' included, while another working helper's and the session's own stay, also when the helper that started the stopped one works on; at a turn's end every ask closes but a working helper's; breaks: a stopped helper's approval stays on screen and Allow fails, or one helper's end closes another's question", () => {
  const helper = (id: string, status: JobInfo["status"], parent = "ses_mate"): JobInfo => ({
    kind: "subagent",
    id,
    sessionID: parent,
    status,
    time: { started: 1 },
    childSessionID: id,
    agent: "General",
    description: id,
  });
  const job = (info: JobInfo) => ({
    running: info.status === "running",
    info,
    call: undefined,
    result: undefined,
  });
  const owners = {
    openCodeSessionId: "ses_mate",
    relatedSessions: new Map<string, string | undefined>([
      ["ses_mate", undefined],
      ["ses_ash", "ses_mate"],
      ["ses_ash_sub", "ses_ash"],
      ["ses_bo", "ses_mate"],
      ["ses_bo_sub", "ses_bo"],
    ]),
    jobs: new Map([
      ["ses_ash", job(helper("ses_ash", "cancelled"))],
      ["ses_bo", job(helper("ses_bo", "running"))],
      ["ses_bo_sub", job(helper("ses_bo_sub", "cancelled", "ses_bo"))],
    ]),
  };
  const asks = [
    { id: "own", sessionID: "ses_mate" },
    { id: "ash", sessionID: "ses_ash" },
    { id: "ash-sub", sessionID: "ses_ash_sub" },
    { id: "bo", sessionID: "ses_bo" },
    { id: "bo-sub", sessionID: "ses_bo_sub" },
  ];
  expect({
    stopped: openCodeAsksEnding(owners, asks, "ses_ash"),
    nestedStopped: openCodeAsksEnding(owners, asks, "ses_bo_sub"),
    turnEnd: openCodeAsksEnding(owners, asks),
  }).toEqual({
    stopped: ["ash", "ash-sub"],
    nestedStopped: ["bo-sub"],
    turnEnd: ["own", "ash", "ash-sub", "bo-sub"],
  });
});

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | reasons.some((reason) => SERVER_FAULTS.has(reason)) && → reasons.every((reason) => SERVER_FAULTS.has(reason)) &&
it("PA-OCOVERLOADED: A refusal OpenCode types as a rate limit whose provider says it is overloaded is no usage limit and says the service is overloaded, while and after OpenCode tries again; a rate limit the provider names stays a usage limit; breaks: an overloaded model service reads as the person's spent plan and parks the conversation until a reset that never comes", () => {
  const answered = (body: unknown) =>
    ({
      type: "provider.rate-limit",
      message: "Too many requests",
      status: 429,
      response: { body: JSON.stringify(body) },
    }) as const;
  const overloaded = answered({
    type: "error",
    error: { type: "overloaded_error", message: "Overloaded" },
  });
  const limited = answered({
    type: "error",
    error: { type: "rate_limit_error", message: "Rate limited" },
  });
  const model = "anthropic/claude-sonnet";
  expect({
    failed: openCodeExecutionFailure(overloaded, model, false).usageLimited,
    retry: openCodeRetryWords(overloaded, model),
    limit: openCodeExecutionFailure(limited, model, false).usageLimited,
  }).toEqual({
    failed: false,
    retry: expect.stringContaining("overloaded"),
    limit: true,
  });
});

// witness: apps/server/src/provider/Layers/codexCompaction.ts | Effect.andThen(Deferred.await(waiter)), → Effect.as(TurnId.make("other")),
it.effect(
  "PA-CODEXCOMPACT: Summarise on Codex starts Codex's own compaction and is the turn Codex then announces, also when the announcement comes before the request's answer, and fails when none comes within 30 seconds; breaks: Codex answers the words /compact and the conversation stays as long",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { client, read, send, settle } = yield* codexLoginsOverMemory;
        const compaction = makeCodexCompaction(client);
        const started = yield* Effect.forkChild(compaction.start("t"));
        yield* settle;
        const request = (yield* read).find((message) => message.method === "thread/compact/start");
        yield* compaction.turnStarted(TurnId.make("compacting"));
        yield* send([{ id: request?.id, result: {} }]);
        yield* settle;
        expect(started.pollUnsafe()).toMatchObject({ _tag: "Success", value: "compacting" });
        const unanswered = yield* Effect.forkChild(compaction.start("t"));
        yield* settle;
        yield* TestClock.adjust("30 seconds");
        yield* settle;
        expect(unanswered.pollUnsafe()?._tag).toBe("Failure");
      }),
    ),
);

// witness: apps/server/src/provider/Layers/codexCompaction.ts | started.value.item.type === "contextCompaction" → started.value.item.type === "agentMessage"
it("PA-CODEXSIZE: A Codex compaction carries the size Codex gave during it, and none when Codex gave none; breaks: the context meter goes blank after Summarise, or keeps the size from before it", () => {
  const event = (method: string, payload: unknown): ProviderEvent => ({
    id: EventId.make(method),
    kind: "notification",
    provider: ProviderDriverKind.make("codex"),
    threadId: ThreadId.make("t"),
    createdAt: "2026-12-22T00:00:00.000Z",
    method,
    payload,
  });
  const tokens = (totalTokens: number) => {
    const breakdown = {
      totalTokens,
      inputTokens: totalTokens,
      cachedInputTokens: 0,
      outputTokens: 0,
      reasoningOutputTokens: 0,
    };
    return event("thread/tokenUsage/updated", {
      threadId: "t",
      turnId: "compacting",
      tokenUsage: { last: breakdown, total: breakdown, modelContextWindow: 258_400 },
    });
  };
  const compacting = event("item/started", {
    threadId: "t",
    turnId: "compacting",
    startedAtMs: 0,
    item: { type: "contextCompaction", id: "c" },
  });
  const ended = event("item/completed", {});
  const size = makeCodexCompactedSize();
  size(tokens(90_000));
  size(compacting);
  expect(size(ended)).toBeUndefined();
  size(compacting);
  size(tokens(4_200));
  expect(size(ended)).toBe(4_200);
});

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | failed.reason === "manual" ? { message → failed.reason === "auto" ? { message
it("PA-OCSUMMARISE: A Summarise OpenCode refuses fails its turn in OpenCode's words, while a compaction it began by itself and could not finish leaves the turn going; breaks: Summarise ends as done with nothing summarised", () => {
  const error = { message: "Nothing to compact yet" };
  expect(openCodeSummariseFailure({ reason: "manual", error })).toEqual({
    message: "Nothing to compact yet",
    usageLimited: false,
  });
  expect(openCodeSummariseFailure({ reason: "auto", error })).toBeUndefined();
});

// witness: apps/server/src/provider/claude/ClaudeFailures.ts | return { status: "failed", errorMessage: words }; → return outcome;
it("PA-CLAUDESUMMARISE: A Summarise Claude Code could not do fails its turn in Claude Code's words, while one that compacted completes; breaks: the conversation reads as summarised though nothing was", () => {
  const ended = { status: "completed", errorMessage: undefined } as const;
  const summaryRefusal = "Not enough messages to compact.";
  expect(summariseOutcome({ summarised: false, summaryRefusal }, ended)).toEqual({
    status: "failed",
    errorMessage: summaryRefusal,
  });
  expect(summariseOutcome({ summarised: true, summaryRefusal }, ended)).toBe(ended);
  expect(summariseOutcome({}, ended)).toBe(ended);
});

// witness: apps/server/src/provider/claude/ClaudeFailures.ts | return error === "rate_limit" && (blockedUntilMs ?? 0) > nowMs; → return error === "rate_limit";
it("PA-CLAUDETHROTTLE: Claude's rate-limit error is the plan's usage limit only while the reset Claude gave for a window it refused is still ahead; with none given, or one already past, it is a passing refusal; breaks: an API key's per-minute throttle ends the run as a used-up Claude plan and the Mate reads Paused with no reset, though sending again a minute later works", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  expect({
    refusedWindowAhead: rateLimitIsUsageLimit("rate_limit", now + 3_600_000, now),
    noWindowRefused: rateLimitIsUsageLimit("rate_limit", undefined, now),
    windowPast: rateLimitIsUsageLimit("rate_limit", now - 1, now),
    otherError: rateLimitIsUsageLimit("server_error", now + 3_600_000, now),
  }).toEqual({
    refusedWindowAhead: true,
    noWindowRefused: false,
    windowPast: false,
    otherError: false,
  });
});

// witness: apps/server/src/provider/claude/ClaudeFailures.ts | (planWindow && info.resetsAt !== undefined) || → planWindow ||
it("PA-CLAUDECREDITS: A refusal Claude reports is a usage limit only when it ends by itself: a plan window, a spend limit held until a date, or extra usage out of credits; usage credits the request needs, extra usage the account cannot get or a bare refusal that names nothing never pause, and words that say credits are needed are no limit whatever the frame said; breaks: a plan without credits for the 1M context reads Paused, marks the account used up and is probed for a reset that never comes", () => {
  const resetsAt = 1_900_000_000;
  const said = (text: string, apiError?: string) =>
    rateLimitRefusal(text, { apiError, chosenContext: true }).credits;
  expect({
    planWindow: rateLimitRefusalIsUsageLimit({ rateLimitType: "five_hour", resetsAt }),
    planWindowNoOverage: rateLimitRefusalIsUsageLimit({
      rateLimitType: "seven_day",
      overageDisabledReason: "overage_not_provisioned",
    }),
    spendLimitUntil: rateLimitRefusalIsUsageLimit({
      errorCode: "credits_required",
      overageDisabledReason: "org_level_disabled_until",
      resetsAt,
    }),
    creditsOnPlanWindow: rateLimitRefusalIsUsageLimit({
      errorCode: "credits_required",
      rateLimitType: "seven_day_overage_included",
      overageDisabledReason: "out_of_credits",
      resetsAt,
    }),
    overageOutOfCredits: rateLimitRefusalIsUsageLimit({
      rateLimitType: "overage",
      overageDisabledReason: "out_of_credits",
    }),
    creditsRequired: rateLimitRefusalIsUsageLimit({ errorCode: "credits_required" }),
    creditsOnWindowNoReset: rateLimitRefusalIsUsageLimit({
      rateLimitType: "five_hour",
      errorCode: "credits_required",
      overageDisabledReason: "overage_not_provisioned",
    }),
    overageNotProvisioned: rateLimitRefusalIsUsageLimit({
      rateLimitType: "overage",
      overageDisabledReason: "overage_not_provisioned",
    }),
    overageSeatDisabled: rateLimitRefusalIsUsageLimit({
      rateLimitType: "overage",
      overageDisabledReason: "member_zero_credit_limit",
    }),
    bareRefusal: rateLimitRefusalIsUsageLimit({}),
    longContextWords: said(
      "API Error: Request rejected (429) · Usage credits are required for long context requests.",
    ),
    creditsModelWords: said(
      "Fable 5.2 requires usage credits. Switch to another model to continue.",
    ),
    creditsModelTag: said("", "model_requires_usage_credits"),
    limitWords: said("You've hit your limit · resets 3pm"),
  }).toEqual({
    planWindow: true,
    planWindowNoOverage: true,
    spendLimitUntil: true,
    creditsOnPlanWindow: true,
    overageOutOfCredits: true,
    creditsRequired: false,
    creditsOnWindowNoReset: false,
    overageNotProvisioned: false,
    overageSeatDisabled: false,
    bareRefusal: false,
    longContextWords: true,
    creditsModelWords: true,
    creditsModelTag: true,
    limitWords: false,
  });
});

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | isCompactTurn(input) → isCompactTurn({ input: "" })
it("PA-AGYSUMMARISE: Summarise reaches agy as its command alone, while any other message carries Mate's instructions after it; breaks: agy reads /compact with instructions behind it as words to answer", () => {
  const sent = (input: string) =>
    antigravityTurnPrompt({ input }, [{ type: "text", text: input }], ["You run in Mate."]);
  expect(sent("/compact")).toEqual([{ type: "text", text: "/compact" }]);
  expect(sent("/compact the build logs")).toEqual([
    { type: "text", text: "/compact the build logs" },
    { type: "text", text: "You run in Mate." },
  ]);
});

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | Effect.match(exitCode, { → Effect.match(Effect.orDie(exitCode) as typeof exitCode, {
it.effect(
  "PA-CODEXKILLED: A Codex whose process a signal killed ends its session as one that crashed does, naming the signal, and only a clean exit ends it closed; breaks: a Codex killed for memory stays as a live session, and every later message to it fails",
  () =>
    Effect.gen(function* () {
      const killed = PlatformError.systemError({
        _tag: "Unknown",
        module: "ChildProcess",
        method: "exitCode",
        description: "Process interrupted due to receipt of signal: 'SIGKILL'",
      });
      const ends = yield* Effect.exit(
        Effect.all([
          codexProcessEnd(Effect.fail(killed)),
          codexProcessEnd(Effect.succeed(1)),
          codexProcessEnd(Effect.succeed(0)),
        ]),
      );
      assert.deepStrictEqual(
        ends,
        Exit.succeed([
          { status: "error", message: "Codex App Server was killed by SIGKILL." },
          { status: "error", message: "Codex App Server exited with code 1." },
          { status: "closed", message: "Codex App Server exited." },
        ]),
      );
    }),
);

// witness: apps/server/src/provider/Layers/codexFailureWords.ts | !willRetry && isCodexUnauthorized(error?.codexErrorInfo) → !willRetry && error?.codexErrorInfo === "unauthorized"
it("PA-LOGINREFUSAL: Only a final unauthorized response marks the turn as refused for sign-in", () => {
  const message = "Request failed";
  for (const [codexErrorInfo, willRetry, expected] of [
    ["unauthorized", false, "Codex could not authenticate."],
    [{ httpConnectionFailed: { httpStatusCode: 401 } }, false, "Codex could not authenticate."],
    [{ httpConnectionFailed: { httpStatusCode: 403 } }, false, message],
    ["unauthorized", true, message],
  ] as const) {
    expect(codexFailureWords({ message, codexErrorInfo }, willRetry)).toBe(expected);
  }
});

// witness: apps/server/src/provider/Layers/codexFailureWords.ts | return willRetry → return !willRetry
it("PA-CODEXCAPACITY: While Codex retries at capacity by itself, the conversation says so and asks for nothing, and only the failure that ends the turn asks for a message; any other failure keeps Codex's words; breaks: a person is told to send a message while the turn still runs", () => {
  const overloaded = {
    message: "Selected model is at capacity. Please try a different model.",
    codexErrorInfo: "serverOverloaded" as const,
  };
  expect(codexFailureWords(overloaded, true)).toBe(
    "Codex is at capacity right now. It keeps trying by itself; you don't have to do anything.",
  );
  expect(codexFailureWords(overloaded, false)).toBe(
    "Codex is at capacity right now. Try again in a minute: send a message to pick up where it left off.",
  );
  expect(codexFailureWords({ message: "Reconnecting... 2/5" }, true)).toBe("Reconnecting... 2/5");
});

// witness: apps/server/src/provider/Layers/codexTurnEffort.ts | ({ id }) => id === "reasoningEffort", → ({ id }) => id === "effort",
it("PA-CODEXEFFORT: A Codex turn whose effort nobody picked runs with the one the picker shows for its model, and with none named where the catalog has none; breaks: the picker shows Medium while Codex works at another effort", () => {
  const capabilities = (currentValue?: string) => ({
    optionDescriptors: [
      {
        id: "reasoningEffort",
        label: "Reasoning",
        type: "select" as const,
        options: [
          { id: "low", label: "Low" },
          { id: "medium", label: "Medium", isDefault: true },
        ],
        ...(currentValue === undefined ? {} : { currentValue }),
      },
    ],
  });
  expect(codexModelEffort({ capabilities: capabilities("low") })).toBe("low");
  expect(codexModelEffort({ capabilities: capabilities() })).toBe("medium");
  expect(codexModelEffort({ capabilities: null })).toBe(undefined);
  expect(codexModelEffort(undefined)).toBe(undefined);
});
