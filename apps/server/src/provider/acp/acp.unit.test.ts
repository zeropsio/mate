import { expect, it } from "@effect/vitest";
import {
  callStep,
  EventId,
  ProviderDriverKind,
  RuntimeRequestId,
  ThreadId,
  TurnId,
  type UserInputQuestion,
  userInputResolution,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import type * as EffectAcpSchema from "effect-acp/compat";
import * as EffectAcpErrors from "effect-acp/errors";
import * as AcpWireSchema from "effect-acp/schema-v1";

import askWire from "../testFixtures/antigravityAskQuestionWire.json" with { type: "json" };
import startWire from "../testFixtures/antigravityStartWire.json" with { type: "json" };
import grokBuildWire from "../testFixtures/grokBuildSignedOutWire.json" with { type: "json" };

import {
  makeAcpContextUsageEvent,
  makeAcpRequestOpenedEvent,
  makeAcpRequestResolvedEvent,
  makeAcpToolCallEvent,
} from "./AcpCoreRuntimeEvents.ts";
import {
  canonicalItemTypeFromAcpToolKind,
  mergeToolCallState,
  parseSessionUpdateEvent,
  permissionAnswerDeclines,
} from "./AcpRuntimeModel.ts";
import { grokSignedInFromInitialize } from "../Layers/GrokProvider.ts";
import {
  extractXAiExitPlanMarkdown,
  makeXAiAskUserQuestionResponse,
  makeXAiExitPlanModeCapturedResponse,
} from "./XAiAcpExtension.ts";
import { PLAN_IS_EMPTY, PLAN_IS_SEEN } from "../proposedPlan.ts";
import { mapAcpToAdapterError } from "./AcpAdapterSupport.ts";
import { make as makeAcpSessionRuntime, requestEndStatus } from "./AcpSessionRuntime.ts";
import { sanitizeAcpStderrExcerpt } from "./AcpStderr.ts";
import {
  antigravityApprovalOptions,
  antigravityAskAnswer,
  antigravityWaitingQuestions,
  extractAntigravityUserInputQuestion,
  isAntigravityAskPrint,
  isAntigravityUserInputRequest,
  makeAntigravityUserInputResponse,
  normalizeAntigravitySessionUpdate,
  normalizeAntigravityToolCall,
  noteAntigravityAsk,
  sanitizeAntigravityToolPayload,
  selectAntigravityPermissionOptionId,
} from "./AntigravityProtocol.ts";
import {
  applyGrokAcpModelSelection,
  grokAcpSpawnArgs,
  grokBuildConfinement,
} from "./GrokAcpSupport.ts";

// witness: apps/server/src/provider/acp/XAiAcpExtension.ts | if (resolution.how === "cancelled") return { outcome: "cancelled" }; → if (resolution.how === "cancelled") return { outcome: "accepted", answers: {} };
it("AP-GROKQUESTION: Grok's question callback returns cancelled on interruption and accepted with the person's reply", () => {
  const question = {
    sessionId: "session-1",
    toolCallId: "question-1",
    mode: "default",
    questions: [{ id: "branch", question: "Which branch?", options: [{ label: "main" }] }],
  } as const;
  expect(makeXAiAskUserQuestionResponse(question, userInputResolution("cancelled"))).toEqual({
    outcome: "cancelled",
  });
  expect(makeXAiAskUserQuestionResponse(question, userInputResolution({ branch: "main" }))).toEqual(
    {
      outcome: "accepted",
      answers: { "Which branch?": ["main"] },
    },
  );
});

// witness: apps/server/src/provider/acp/XAiAcpExtension.ts | planned ? PLAN_IS_SEEN : PLAN_IS_EMPTY → PLAN_IS_SEEN
it("AP-GROKPLAN: Grok leaving plan mode proposes the plan it names, else its last draft, and with neither it proposes none and is told that the person sees none; breaks: Grok waits for an answer to a plan nobody was shown", () => {
  const exit = (planContent?: string) => ({
    sessionId: "s1",
    toolCallId: "t1",
    ...(planContent === undefined ? {} : { planContent }),
  });
  const read = (planContent?: string, draft?: string) => {
    const plan = extractXAiExitPlanMarkdown(exit(planContent), draft);
    return [plan, makeXAiExitPlanModeCapturedResponse(plan !== undefined).feedback];
  };
  expect(read("# Plan", "# Draft")).toEqual(["# Plan", PLAN_IS_SEEN]);
  expect(read(undefined, "# Draft")).toEqual(["# Draft", PLAN_IS_SEEN]);
  expect(read(" ", " ")).toEqual([undefined, PLAN_IS_EMPTY]);
});

const makeGrokRecordingRuntime = () => {
  const modelCalls: Array<{
    modelId: string;
    meta?: { readonly [key: string]: unknown } | null;
  }> = [];
  const runtime = {
    setSessionModel: (modelId: string, meta?: { readonly [key: string]: unknown } | null) =>
      Effect.sync(() => {
        modelCalls.push(meta === undefined ? { modelId } : { modelId, meta });
        return {};
      }),
    setModel: () => Effect.die("A v1 session never sets its model through a config option."),
  };
  return { runtime, modelCalls };
};

const permissionRequest = {
  sessionId: "session-1",
  toolCall: { toolCallId: "command-1", kind: "execute", title: "Run command" },
  options: [
    { optionId: "remember-this-command", name: "Allow always", kind: "allow_always" },
    { optionId: "run-this-time", name: "Allow", kind: "allow_once" },
    { optionId: "stop-this-command", name: "Deny", kind: "reject_once" },
  ],
} satisfies EffectAcpSchema.RequestPermissionRequest;

const questionRequest = {
  sessionId: "session-1",
  toolCall: {
    toolCallId: "interaction_9960062f",
    status: "pending",
    title: "Which result label should be used for the verification?",
    rawInput: {},
  },
  options: [
    { optionId: "1", name: "Verified", kind: "allow_once" },
    { optionId: "2", name: "Needs review", kind: "allow_once" },
  ],
} satisfies EffectAcpSchema.RequestPermissionRequest;

const commandStarted = {
  sessionId: "session-1",
  update: {
    sessionUpdate: "tool_call",
    toolCallId: "fc28d0af6ad14be8bbba20f4258d4d3e",
    title: "run_command",
    kind: "execute",
    status: "in_progress",
    rawInput: { CommandLine: "cat probe.txt", Cwd: "/workspace" },
  },
} satisfies EffectAcpSchema.SessionNotification;

const commandCompleted = {
  sessionId: "session-1",
  update: {
    toolCallId: commandStarted.update.toolCallId,
    status: "completed",
    rawOutput: {
      commandLine: "cat probe.txt",
      workingDir: "/workspace",
      exitCode: 0,
      exit_code: 0,
      combinedOutput: "after\n",
      formatted_output: "after\n",
    },
    sessionUpdate: "tool_call_update",
  },
} satisfies EffectAcpSchema.SessionNotification;

const imageNotification = {
  sessionId: "session-1",
  update: {
    sessionUpdate: "tool_call_update",
    toolCallId: "image-1",
    status: "completed",
    rawOutput: { imageName: "result", imagePath: "file:///workspace/brain/result%20image.png" },
    content: [
      {
        type: "content",
        content: {
          type: "image",
          mimeType: "image/png",
          data: "inline-image-bytes".repeat(50_000),
        },
      },
      { type: "content", content: { type: "text", text: "Saved the image." } },
      { type: "diff", path: "/workspace/note.txt", oldText: "old", newText: "new" },
    ],
  },
} satisfies EffectAcpSchema.SessionNotification;

const commandPermissionRequest = {
  kind: "execute" as const,
  detail: "cat package.json",
  toolCall: {
    toolCallId: "tool-1",
    kind: "execute",
    status: "pending" as const,
    command: "cat package.json",
    detail: "cat package.json",
    data: { toolCallId: "tool-1", kind: "execute" },
  },
};

function parseToolUpdate(notification: EffectAcpSchema.SessionNotification) {
  const result = parseSessionUpdateEvent(normalizeAntigravitySessionUpdate(notification));
  const event = result.events[0];
  if (event?._tag !== "ToolCallUpdated") {
    throw new Error("Expected a tool update.");
  }
  return event;
}

// witness: apps/server/src/provider/acp/AcpStderr.ts | sk-[A-Za-z0-9][A-Za-z0-9_-]{7,} → sk-[A-Za-z0-9]{8,}
it("AP1: A provider's stderr excerpt shown on an error replaces the home directory with `~` and hides pairing links, bearer, basic and x-api-key credentials and secret keys, hyphenated project, service and Anthropic keys included", () => {
  const excerpt = sanitizeAcpStderrExcerpt(
    [
      "Invalid project config at /Users/ada/.cursor/cli.json",
      "Authorization: Bearer secret-token-value",
      "Visit http://localhost:5733/pair#token=ABCDEF for pairing",
      "key=sk-abcdefghijklmnopqrstuv",
    ].join("\n"),
    { HOME: "/Users/ada" },
  );
  expect(excerpt).toContain("Invalid project config at ~/.cursor/cli.json");
  expect(excerpt).toContain("Bearer [redacted]");
  expect(excerpt).toContain("[pairing-url]");
  expect(excerpt).toContain("[redacted]");
  expect(excerpt).not.toContain("secret-token-value");
  expect(excerpt).not.toContain("ABCDEF");
  expect(excerpt).not.toContain("sk-abcdefghijklmnopqrstuv");

  const hyphenated = sanitizeAcpStderrExcerpt(
    [
      "openai=sk-proj-abcdefghijklmnopqrstuvwxyz012345",
      "svc=sk-svcacct-abcdefghijklmnopqrstuvwxyz012345",
      "anthropic=sk-ant-api03-abcdefghijklmnopqrstuvwxyz012345",
      "Authorization: Basic dXNlcjpwYXNz",
      "x-api-key: ant-api-key-value",
    ].join("\n"),
  );
  expect(hyphenated).toContain("[redacted]");
  expect(hyphenated).toContain("Authorization: Basic [redacted]");
  expect(hyphenated).toContain("x-api-key: [redacted]");
  expect(hyphenated).not.toContain("sk-proj-");
  expect(hyphenated).not.toContain("sk-svcacct-");
  expect(hyphenated).not.toContain("sk-ant-api03-");
  expect(hyphenated).not.toContain("abcdefghijklmnopqrstuvwxyz012345");
  expect(hyphenated).not.toContain("dXNlcjpwYXNz");
  expect(hyphenated).not.toContain("ant-api-key-value");
});

// witness: apps/server/src/provider/acp/GrokAcpSupport.ts | : [...(yield* besideTheWayDown(confine.reads, entriesOf)), `${confine.reads}/.*`]; → : [...(yield* besideTheWayDown(confine.reads, entriesOf))];
it.effect(
  "AP20: A read-only thread's Grok Build starts refusing every read beside the way down to its working folder and in that folder's dot-folders, the refusals on the argv before its mode so no config file can lift them",
  () =>
    Effect.gen(function* () {
      const entries: Readonly<Record<string, ReadonlyArray<string>>> = {
        "/": ["etc", "home", "tmp", "var"],
        "/var": ["lib", "www"],
      };
      const confinement = yield* grokBuildConfinement({ reads: "/var/www" }, (directory) =>
        Effect.succeed(entries[directory] ?? []),
      );
      expect(grokAcpSpawnArgs("approval-required", confinement)).toEqual([
        "--deny",
        "Read(/etc)",
        "--deny",
        "Read(/etc/**)",
        "--deny",
        "Read(/home)",
        "--deny",
        "Read(/home/**)",
        "--deny",
        "Read(/tmp)",
        "--deny",
        "Read(/tmp/**)",
        "--deny",
        "Read(/var/lib)",
        "--deny",
        "Read(/var/lib/**)",
        "--deny",
        "Read(/var/www/.*)",
        "--deny",
        "Read(/var/www/.*/**)",
        "--permission-mode",
        "default",
        "agent",
        "stdio",
      ]);
    }),
);

// witness: apps/server/src/provider/acp/GrokAcpSupport.ts | : [...(yield* besideTheWayDown(confine.writes, entriesOf)), `${confine.writes}/.git`]; → : [...(yield* besideTheWayDown(confine.writes, entriesOf))];
it.effect(
  "AP22: A crew writer's Grok Build refuses every edit beside the way down to its copy and into the copy's git internals, and every read outside the code",
  () =>
    Effect.gen(function* () {
      const entries: Readonly<Record<string, ReadonlyArray<string>>> = {
        "/": ["tmp", "var"],
        "/var": ["www"],
        "/var/www": [".mate", "api", "app"],
        "/var/www/app": [".crew", "README.md"],
        "/var/www/app/.crew": ["sol", "vera"],
      };
      const confinement = yield* grokBuildConfinement(
        { reads: "/var/www", writes: "/var/www/app/.crew/sol" },
        (directory) => Effect.succeed(entries[directory] ?? []),
      );
      expect(confinement.filter((_, index) => index % 2 === 1)).toEqual([
        "Read(/tmp)",
        "Read(/tmp/**)",
        "Read(/var/www/.*)",
        "Read(/var/www/.*/**)",
        "Edit(/tmp)",
        "Edit(/tmp/**)",
        "Edit(/var/www/.mate)",
        "Edit(/var/www/.mate/**)",
        "Edit(/var/www/api)",
        "Edit(/var/www/api/**)",
        "Edit(/var/www/app/README.md)",
        "Edit(/var/www/app/README.md/**)",
        "Edit(/var/www/app/.crew/vera)",
        "Edit(/var/www/app/.crew/vera/**)",
        "Edit(/var/www/app/.crew/sol/.git)",
        "Edit(/var/www/app/.crew/sol/.git/**)",
      ]);
      expect(confinement.filter((_, index) => index % 2 === 0)).toEqual(
        Array.from({ length: 16 }, () => "--deny"),
      );
    }),
);

const decodeWireError = Schema.decodeUnknownSync(AcpWireSchema.Error);

// witness: apps/server/src/provider/acp/AcpAdapterSupport.ts | if ((isAcpTransportError(error) && error.method === "authenticate") || needsSignIn(error)) { → if (isAcpTransportError(error) && error.method === "authenticate") {
it('AP-SIGNED-OUT: Grok Build\'s refusal of a session for want of a sign-in (recorded, 2.0.15) tells the person Grok Build is not signed in, and an unknown method or another refusal keeps its own words; breaks: a Mate whose Grok Build is not signed in fails each start with ACP\'s "Authentication required" or "Method not found"', () => {
  const grok = ProviderDriverKind.make("grok");
  const startFailure = (error: unknown) =>
    mapAcpToAdapterError(
      grok,
      ThreadId.make("thread"),
      "session/start",
      EffectAcpErrors.AcpRequestError.fromProtocolError(decodeWireError(error), {
        method: "session/new",
      }),
    ).detail;
  expect(startFailure(grokBuildWire.sessionNewSignedOut.error)).toBe(
    "Grok Build is not signed in. Sign this Mate in with Grok Build, then send your message.",
  );
  expect(startFailure({ code: -32601, message: "Method not found" })).toBe("Method not found");
  expect(startFailure({ code: -32602, message: "Invalid params" })).toBe("Invalid params");
});

// witness: apps/server/src/provider/acp/AcpSessionRuntime.ts | ): "failed" | "interrupted" => (Cause.hasInterruptsOnly(cause) ? "interrupted" : "failed"); → ): "failed" | "interrupted" => "failed";
it.effect(
  "AP-PROMPT-ENDED: A request the driver stops waiting for because the turn ended another way, as Grok Build's session/prompt once its _x.ai/session/prompt_complete arrives first, ends interrupted, and one the agent refuses (recorded, 2.0.15) ends failed; breaks: every Grok Build turn that ended well logs its session/prompt as failed",
  () =>
    Effect.gen(function* () {
      const ends: Array<string> = [];
      const request = (answer: Effect.Effect<string, EffectAcpErrors.AcpError>) =>
        answer.pipe(
          Effect.onError((cause) => Effect.sync(() => ends.push(requestEndStatus(cause)))),
        );
      // The turn ends on the completion notification while session/prompt has not answered yet.
      yield* Effect.raceFirst(request(Effect.never), Effect.succeed("prompt_complete"));
      yield* request(
        Effect.fail(
          EffectAcpErrors.AcpRequestError.fromProtocolError(
            decodeWireError(grokBuildWire.sessionNewSignedOut.error),
            { method: "session/prompt" },
          ),
        ),
      ).pipe(Effect.ignore);
      expect(ends).toEqual(["interrupted", "failed"]);
    }),
);

// witness: apps/server/src/provider/Layers/GrokProvider.ts | return typeof named === "string" && named.length > 0; → return named !== undefined;
it("AP-GROK-SIGNED-IN: Grok Build reads as signed in only when its initialize names a default sign-in method, as it does signed in through Cursor (recorded, 2.0.15), and as signed out when it names none, as it does with no sign-in or only a legacy Grok login; breaks: the card says Authenticated while every session is refused", () => {
  const signedOut = grokBuildWire.initialize
    .response as unknown as EffectAcpSchema.InitializeResponse;
  const signedIn = {
    ...signedOut,
    ...grokBuildWire.initializeSignedIn,
    _meta: { ...signedOut._meta, ...grokBuildWire.initializeSignedIn._meta },
  } as unknown as EffectAcpSchema.InitializeResponse;
  expect(grokSignedInFromInitialize(signedOut)).toBe(false);
  expect(grokSignedInFromInitialize(signedIn)).toBe(true);
});

// witness: apps/server/src/provider/acp/GrokAcpSupport.ts | return ["--permission-mode", "default", "agent", "stdio"]; → return ["agent", "stdio"];
it("AP4: Grok starts in its ask mode under supervised, accept-edits under auto-accept-edits, auto under auto and always-approve only under full access, the mode on the argv so a config file cannot override it, and with no mode it inherits its own config", () => {
  expect(grokAcpSpawnArgs()).toEqual(["agent", "stdio"]);
  expect(grokAcpSpawnArgs("approval-required")).toEqual([
    "--permission-mode",
    "default",
    "agent",
    "stdio",
  ]);
  expect(grokAcpSpawnArgs("full-access")).toEqual(["agent", "--always-approve", "stdio"]);
  expect(grokAcpSpawnArgs("auto-accept-edits")).toEqual([
    "--permission-mode",
    "acceptEdits",
    "agent",
    "stdio",
  ]);
  expect(grokAcpSpawnArgs("auto")).toEqual(["--permission-mode", "auto", "agent", "stdio"]);
});

// witness: apps/server/src/provider/acp/GrokAcpSupport.ts | input.requestedModelId === GROK_DEFAULT_MODEL_SLUG ? undefined : input.requestedModelId; → input.requestedModelId;
it.effect(
  "AP5: A Grok model selection switches the session's model only when another model is asked for, and never sends the product slug `grok-build`, which keeps the session's current model",
  () =>
    Effect.gen(function* () {
      const differs = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: differs.runtime,
          currentModelId: "grok-build",
          requestedModelId: "grok-mock-alt",
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-mock-alt");
      expect(differs.modelCalls).toEqual([{ modelId: "grok-mock-alt" }]);

      const matches = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: matches.runtime,
          currentModelId: "grok-build",
          requestedModelId: "grok-build",
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-build");
      expect(matches.modelCalls).toEqual([]);

      const productSlug = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: productSlug.runtime,
          currentModelId: "grok-4.6",
          requestedModelId: "grok-build",
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-4.6");
      expect(productSlug.modelCalls).toEqual([]);

      const none = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: none.runtime,
          currentModelId: "grok-build",
          requestedModelId: undefined,
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-build");
      expect(none.modelCalls).toEqual([]);
    }),
);

// witness: apps/server/src/provider/acp/GrokAcpSupport.ts | reasoningProvided && reasoningEffort !== input.currentReasoningEffort; → reasoningEffort !== input.currentReasoningEffort;
it.effect(
  "AP6: A Grok selection carries a reasoning effort only when one was asked for and is a valid token, and a selection that omits the effort never clears the current one",
  () =>
    Effect.gen(function* () {
      const asked = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: asked.runtime,
          currentModelId: "grok-4.6",
          currentReasoningEffort: "high",
          requestedModelId: "grok-4.6",
          requestedReasoningEffort: "xhigh",
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-4.6");
      expect(asked.modelCalls).toEqual([
        { modelId: "grok-4.6", meta: { reasoningEffort: "xhigh" } },
      ]);

      const omitted = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: omitted.runtime,
          currentModelId: "grok-4.6",
          currentReasoningEffort: "high",
          requestedModelId: "grok-4.6",
          requestedReasoningEffort: undefined,
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-4.6");
      expect(omitted.modelCalls).toEqual([]);

      const malformed = makeGrokRecordingRuntime();
      yield* applyGrokAcpModelSelection({
        selectsModelByConfigOption: false,
        runtime: malformed.runtime,
        currentModelId: "grok-4.6",
        currentReasoningEffort: "high",
        requestedModelId: "grok-4.6",
        requestedReasoningEffort: "not a token",
        mapError: (cause) => cause.message,
      });
      expect(malformed.modelCalls).toEqual([{ modelId: "grok-4.6" }]);

      const productSlug = makeGrokRecordingRuntime();
      expect(
        yield* applyGrokAcpModelSelection({
          selectsModelByConfigOption: false,
          runtime: productSlug.runtime,
          currentModelId: "grok-4.6",
          currentReasoningEffort: "high",
          requestedModelId: "grok-build",
          requestedReasoningEffort: "xhigh",
          mapError: (cause) => cause.message,
        }),
      ).toBe("grok-4.6");
      expect(productSlug.modelCalls).toEqual([
        { modelId: "grok-4.6", meta: { reasoningEffort: "xhigh" } },
      ]);
    }),
);

// witness: apps/server/src/provider/acp/AcpCoreRuntimeEvents.ts | return "exec_command_approval"; → return "dynamic_tool_call";
it("AP7: An ACP permission request for a command opens and resolves as a command approval, one for an edit as a file-change approval, and one of any other kind, a future kind included, as a generic tool approval", () => {
  const stamp = { eventId: "event-1" as never, createdAt: "2026-03-27T00:00:00.000Z" };
  const command = {
    stamp,
    provider: ProviderDriverKind.make("cursor"),
    threadId: "thread-1" as never,
    turnId: TurnId.make("turn-1"),
    requestId: RuntimeRequestId.make("request-1"),
    permissionRequest: commandPermissionRequest,
  };
  expect(
    makeAcpRequestOpenedEvent({
      ...command,
      detail: "cat package.json",
      args: { command: ["cat", "package.json"] },
      source: "acp.jsonrpc",
      method: "session/request_permission",
      rawPayload: { sessionId: "session-1" },
    }),
  ).toMatchObject({ type: "request.opened", payload: { requestType: "exec_command_approval" } });
  expect(makeAcpRequestResolvedEvent({ ...command, decision: "accept" })).toMatchObject({
    type: "request.resolved",
    payload: { requestType: "exec_command_approval" },
  });

  expect(
    makeAcpRequestOpenedEvent({
      stamp: { eventId: "approval-1" as never, createdAt: "2026-09-02T00:00:00.000Z" },
      provider: ProviderDriverKind.make("antigravity"),
      threadId: "thread-1" as never,
      turnId: TurnId.make("turn-1"),
      requestId: RuntimeRequestId.make("request-1"),
      permissionRequest: { kind: "edit" },
      approvalOptions: [
        { decision: "accept", label: "Allow once" },
        { decision: "decline", label: "Reject" },
      ],
      detail: "Edit package.json",
      args: {},
      source: "acp.jsonrpc",
      method: "session/request_permission",
      rawPayload: { sessionId: "session-1" },
    }),
  ).toMatchObject({ type: "request.opened", payload: { requestType: "file_change_approval" } });

  for (const kind of ["search", "fetch", "other", "unknown", "future-tool-kind"]) {
    const request = {
      stamp,
      provider: ProviderDriverKind.make("cursor"),
      threadId: "thread-1" as never,
      turnId: TurnId.make("turn-1"),
      requestId: RuntimeRequestId.make(`request-${kind}`),
      permissionRequest: { kind },
    };
    expect(
      makeAcpRequestOpenedEvent({
        ...request,
        detail: kind,
        args: {},
        source: "acp.jsonrpc",
        method: "session/request_permission",
        rawPayload: { sessionId: "session-1" },
      }),
    ).toMatchObject({ type: "request.opened", payload: { requestType: "dynamic_tool_call" } });
    expect(makeAcpRequestResolvedEvent({ ...request, decision: "accept" })).toMatchObject({
      type: "request.resolved",
      payload: { requestType: "dynamic_tool_call" },
    });
  }
});

// witness: apps/server/src/provider/acp/AcpCoreRuntimeEvents.ts | ...(input.approvalOptions !== undefined ? { options: input.approvalOptions } : {}), → options: input.approvalOptions ?? [],
it("AP8: An ACP approval offers exactly the choices the provider sent, without a remembered-allow added, and a request that sent none carries no choices", () => {
  const offered = makeAcpRequestOpenedEvent({
    stamp: { eventId: "approval-1" as never, createdAt: "2026-09-02T00:00:00.000Z" },
    provider: ProviderDriverKind.make("antigravity"),
    threadId: "thread-1" as never,
    turnId: TurnId.make("turn-1"),
    requestId: RuntimeRequestId.make("request-1"),
    permissionRequest: { kind: "edit" },
    approvalOptions: [
      { decision: "accept", label: "Allow once" },
      { decision: "decline", label: "Reject" },
    ],
    detail: "Edit package.json",
    args: {},
    source: "acp.jsonrpc",
    method: "session/request_permission",
    rawPayload: { sessionId: "session-1" },
  });
  expect(offered).toHaveProperty("payload.options", [
    { decision: "accept", label: "Allow once" },
    { decision: "decline", label: "Reject" },
  ]);

  const none = makeAcpRequestOpenedEvent({
    stamp: { eventId: "event-1" as never, createdAt: "2026-03-27T00:00:00.000Z" },
    provider: ProviderDriverKind.make("cursor"),
    threadId: "thread-1" as never,
    turnId: TurnId.make("turn-1"),
    requestId: RuntimeRequestId.make("request-1"),
    permissionRequest: commandPermissionRequest,
    detail: "cat package.json",
    args: { command: ["cat", "package.json"] },
    source: "acp.jsonrpc",
    method: "session/request_permission",
    rawPayload: { sessionId: "session-1" },
  });
  expect(none).not.toHaveProperty("payload.options");
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | return option?.optionId.trim() ? option.optionId : undefined; → return option?.optionId ?? request.options[0]?.optionId;
it("AP9: An Antigravity approval answers only with an option the agent offered, allow-once for accept, allow-always for this thread or always, reject-once for decline and nothing for cancel, and nothing at all when the matching kind is missing", () => {
  expect(selectAntigravityPermissionOptionId(permissionRequest, "accept")).toBe("run-this-time");
  expect(selectAntigravityPermissionOptionId(permissionRequest, "acceptForSession")).toBe(
    "remember-this-command",
  );
  expect(selectAntigravityPermissionOptionId(permissionRequest, "acceptAlways")).toBe(
    "remember-this-command",
  );
  expect(selectAntigravityPermissionOptionId(permissionRequest, "decline")).toBe(
    "stop-this-command",
  );
  expect(selectAntigravityPermissionOptionId(permissionRequest, "cancel")).toBeUndefined();

  const withoutAlways = {
    ...permissionRequest,
    options: permissionRequest.options.filter((option) => option.kind !== "allow_always"),
  };
  expect(selectAntigravityPermissionOptionId(withoutAlways, "acceptAlways")).toBeUndefined();
  expect(selectAntigravityPermissionOptionId(withoutAlways, "acceptForSession")).toBeUndefined();
  expect(selectAntigravityPermissionOptionId(withoutAlways, "accept")).toBe("run-this-time");
  expect(
    selectAntigravityPermissionOptionId({ ...withoutAlways, options: [] }, "decline"),
  ).toBeUndefined();
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | const text = warning?.message?.trim() || warning?.title?.trim(); → const text = warning?.title?.trim();
it("AP10: Antigravity offers a person only the decisions the request can honor, then Cancel, and shows the agent's prompt-injection warning text on the remembered approval", () => {
  const risky = {
    ...permissionRequest,
    options: [
      {
        optionId: "remember-this-command",
        name: "Allow Always (risky)",
        kind: "allow_always",
        _meta: {
          "agy.security.warning": {
            severity: "high",
            risk: "prompt_injection",
            title: "Allowing always can be risky",
            message: "Untrusted files could re-run this action without asking.",
          },
        },
      },
      { optionId: "run-this-time", name: "Allow", kind: "allow_once" },
      { optionId: "stop-this-command", name: "Deny", kind: "reject_once" },
    ],
  } satisfies EffectAcpSchema.RequestPermissionRequest;
  expect(antigravityApprovalOptions(risky)).toEqual([
    { decision: "accept", label: "Allow once" },
    {
      decision: "acceptForSession",
      label: "Allow for this thread",
      warning: "Untrusted files could re-run this action without asking.",
    },
    { decision: "decline", label: "Deny" },
    { decision: "cancel", label: "Cancel" },
  ]);
  expect(antigravityApprovalOptions(permissionRequest)[1]).not.toHaveProperty("warning");
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | const option = matchingLabels.length === 1 ? matchingLabels[0] : undefined; → const option = matchingLabels[0];
it("AP11: A native Antigravity question reaches the person as a single-choice question, never as an approval, and the answer goes back as the chosen option's exact id, a reject-labelled choice included, or by its label only when exactly one option bears it", () => {
  expect(isAntigravityUserInputRequest(questionRequest)).toBe(true);
  expect(selectAntigravityPermissionOptionId(questionRequest, "accept")).toBeUndefined();
  expect(extractAntigravityUserInputQuestion(questionRequest)).toEqual({
    id: "interaction_9960062f",
    header: "Question",
    question: "Which result label should be used for the verification?",
    multiSelect: false,
    allowCustomAnswer: false,
    options: [
      { value: "1", label: "Verified", description: "Verified" },
      { value: "2", label: "Needs review", description: "Needs review" },
    ],
  });
  expect(extractAntigravityUserInputQuestion(permissionRequest)).toBeUndefined();

  for (const answer of ["1", ["1"], "Verified"]) {
    expect(
      makeAntigravityUserInputResponse(questionRequest, { interaction_9960062f: answer }),
    ).toEqual({ outcome: { outcome: "selected", optionId: "1" } });
  }
  const opaque = {
    ...questionRequest,
    options: [{ optionId: " choice: opaque ", name: "Keep", kind: "allow_once" as const }],
  };
  expect(
    makeAntigravityUserInputResponse(opaque, { interaction_9960062f: " choice: opaque " }),
  ).toEqual({ outcome: { outcome: "selected", optionId: " choice: opaque " } });

  const reject = {
    ...questionRequest,
    options: [{ optionId: "deny", name: "Do not trust", kind: "reject_once" as const }],
  };
  expect(makeAntigravityUserInputResponse(reject, { interaction_9960062f: "deny" })).toEqual({
    outcome: { outcome: "selected", optionId: "deny" },
  });

  const sameLabels = {
    ...questionRequest,
    options: questionRequest.options.map((option) => ({ ...option, name: "Same label" })),
  };
  expect(
    extractAntigravityUserInputQuestion(sameLabels)?.options.map((option) => option.value),
  ).toEqual(["1", "2"]);
  expect(
    makeAntigravityUserInputResponse(sameLabels, { interaction_9960062f: "Same label" }),
  ).toBeUndefined();
  expect(makeAntigravityUserInputResponse(sameLabels, { interaction_9960062f: "2" })).toEqual({
    outcome: { outcome: "selected", optionId: "2" },
  });
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | if (!option.optionId.trim() || ids.has(option.optionId)) { → if (!option.optionId.trim()) {
it("AP12: An unusable answer to a native question (empty, free text, several choices, another shape) or a question with a missing or duplicate option id sends nothing and keeps the question open", () => {
  for (const answer of [
    undefined,
    null,
    "",
    "arbitrary answer",
    [],
    ["1", "2"],
    { answer: "1" },
    1,
  ]) {
    expect(
      makeAntigravityUserInputResponse(questionRequest, { interaction_9960062f: answer }),
    ).toBeUndefined();
  }
  for (const optionId of ["", "1"]) {
    const request = {
      ...questionRequest,
      options: [questionRequest.options[0]!, { ...questionRequest.options[1]!, optionId }],
    };
    expect(extractAntigravityUserInputQuestion(request)).toBeUndefined();
    expect(
      makeAntigravityUserInputResponse(request, { interaction_9960062f: "1" }),
    ).toBeUndefined();
  }
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | input?.WorkingDirectory ?? → input?.Cwd ??
it("AP13: A captured Antigravity command shows its command line, working directory, output and exit code under every native field name, and a command that exits nonzero is a failed call, as under every other agent", () => {
  const initial = parseToolUpdate(commandStarted).toolCall;
  const completed = parseToolUpdate(commandCompleted).toolCall;
  expect(normalizeAntigravityToolCall(mergeToolCallState(initial, completed))).toMatchObject({
    kind: "execute",
    status: "completed",
    command: "cat probe.txt",
    detail: "cat probe.txt",
    data: {
      command: "cat probe.txt",
      cwd: "/workspace",
      item: {
        command: "cat probe.txt",
        cwd: "/workspace",
        aggregatedOutput: "after\n",
        exitCode: 0,
      },
    },
  });

  for (const rawInput of [
    { CommandLine: "pwd", Cwd: "/one" },
    { CommandLine: "pwd", WorkingDirectory: "/one" },
    { command_line: "pwd", working_dir: "/one" },
    { commandLine: "pwd", workingDir: "/one" },
    { command: "pwd", cwd: "/one" },
  ]) {
    const event = parseToolUpdate({
      ...commandStarted,
      update: { ...commandStarted.update, rawInput },
    });
    expect(normalizeAntigravityToolCall(event.toolCall)).toMatchObject({
      command: "pwd",
      detail: "pwd",
      data: { item: { command: "pwd", cwd: "/one" } },
    });
  }

  const history = parseToolUpdate({
    ...commandCompleted,
    update: {
      ...commandCompleted.update,
      rawOutput: {
        command_line: "test -f missing.txt",
        working_dir: "/workspace",
        combined_output: "",
        exit_code: 1,
      },
    },
  });
  expect(normalizeAntigravityToolCall(history.toolCall)).toMatchObject({
    kind: "execute",
    status: "failed",
    command: "test -f missing.txt",
    data: { item: { cwd: "/workspace", aggregatedOutput: "", exitCode: 1 } },
  });
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | if (/^data:image\//i.test(value) || budget.text <= 0) { → if (budget.text <= 0) {
it("AP14: Antigravity tool output reaching the conversation stays bounded and keeps its end, and no inline image bytes, image blob or image data URL reaches it, while the rest of the tool's content stays", () => {
  const output = `${"output line\n".repeat(20_000)}last line\n`;
  const event = parseToolUpdate({
    ...commandCompleted,
    update: {
      ...commandCompleted.update,
      rawOutput: {
        ...commandCompleted.update.rawOutput,
        combinedOutput: output,
        formatted_output: output,
      },
    },
  });
  const toolCall = normalizeAntigravityToolCall(event.toolCall);
  expect(toolCall.data).toMatchObject({
    item: { aggregatedOutput: expect.stringContaining("last line\n") },
    rawOutput: { combinedOutput: expect.stringContaining("last line\n") },
  });
  expect(JSON.stringify(toolCall).length).toBeLessThan(20_000);
  expect(JSON.stringify(event.rawPayload).length).toBeLessThan(10_000);
  expect(JSON.stringify(event.rawPayload)).not.toContain("formatted_output");

  const normalized = normalizeAntigravitySessionUpdate(imageNotification);
  expect(JSON.stringify(normalized)).not.toContain("inline-image-bytes");
  expect(normalized.update).toMatchObject({
    content: [
      { type: "content", content: { type: "text", text: "Saved the image." } },
      { type: "diff", path: "/workspace/note.txt", oldText: "old", newText: "new" },
    ],
  });

  const serialized = JSON.stringify(
    sanitizeAntigravityToolPayload({
      rawOutput: {
        text: "a".repeat(100_000),
        result: { mimeType: "image/png", blob: "image-blob".repeat(100_000) },
        image: { type: "image", data: "inline-image".repeat(100_000) },
        uri: "data:image/png;base64,inline-data-url",
      },
    }),
  );
  expect(serialized.length).toBeLessThan(9_000);
  expect(serialized).not.toContain("image-blob");
  expect(serialized).not.toContain("inline-image");
  expect(serialized).not.toContain("inline-data-url");
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | return /^[a-z][a-z\d+.-]*:/i.test(path) && !/^[a-z]:[\\/]/i.test(path) ? undefined : path; → return path;
it("AP15: Only a local image path (a workspace path, a Windows path or a local file URL) becomes a tool's image, never a web address, another host's file URL or a data URL", () => {
  for (const [imagePath, expected] of [
    ["/workspace/result.png", "/workspace/result.png"],
    ["C:\\work\\result.png", "C:\\work\\result.png"],
    ["file:///C:/work/result.png", "C:/work/result.png"],
    ["https://example.com/result.png", undefined],
    ["file://another-host/result.png", undefined],
    ["data:image/png;base64,AAAA", undefined],
  ] as const) {
    const toolCall = normalizeAntigravityToolCall({
      toolCallId: "image-1",
      data: { rawOutput: { imagePath } },
    });
    expect(toolCall.data.imagePath).toBe(expected);
  }

  expect(
    normalizeAntigravityToolCall(
      parseToolUpdate(normalizeAntigravitySessionUpdate(imageNotification)).toolCall,
    ).data.imagePath,
  ).toBe("/workspace/brain/result image.png");
});

// witness: apps/server/src/provider/acp/AcpRuntimeModel.ts | ...(next.declined || previous?.declined ? { declined: true as const } : {}), → ...(next.declined ? { declined: true as const } : {}),
it("AP19: A call whose permission ask was answered with one of the ask's own reject options ends declined, though its agent then reports it completed or failed; an allow, a cancelled ask and an option the ask never offered leave the call as its agent reports it", () => {
  // The asks as Cursor (cursor-agent 2026.10.22) and Antigravity (agy 1.5.18) send them.
  const cursorAsk = {
    sessionId: "session-1",
    toolCall: { toolCallId: "call-1", kind: "execute", title: "`wc -l a.txt`" },
    options: [
      { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
      { optionId: "allow-always", name: "Allow always", kind: "allow_always" },
      { optionId: "reject-once", name: "Reject", kind: "reject_once" },
    ],
  } satisfies EffectAcpSchema.RequestPermissionRequest;
  const agyAsk = {
    sessionId: "session-1",
    toolCall: { toolCallId: "call-1", kind: "execute", title: "wc -l a.txt" },
    options: [
      { optionId: "allow", name: "Allow", kind: "allow_once" },
      { optionId: "deny", name: "Deny", kind: "reject_once" },
      { optionId: "never", name: "Never", kind: "reject_always" },
    ],
  } satisfies EffectAcpSchema.RequestPermissionRequest;
  const picked = (optionId: string): EffectAcpSchema.RequestPermissionResponse => ({
    outcome: { outcome: "selected", optionId },
  });
  const endsAs = (
    ask: EffectAcpSchema.RequestPermissionRequest,
    answer: EffectAcpSchema.RequestPermissionResponse,
    reported: "completed" | "failed",
  ) => {
    const asked = {
      toolCallId: "call-1",
      kind: "execute",
      status: "inProgress" as const,
      data: {},
    };
    const tracked = permissionAnswerDeclines(ask, answer)
      ? { ...asked, declined: true as const }
      : asked;
    const update = parseSessionUpdateEvent({
      sessionId: "session-1",
      update: { sessionUpdate: "tool_call_update", toolCallId: "call-1", status: reported },
    }).events.find((event) => event._tag === "ToolCallUpdated");
    if (update?._tag !== "ToolCallUpdated") throw new Error("no tool call update");
    const event = makeAcpToolCallEvent({
      stamp: { eventId: "event-1" as never, createdAt: "2026-11-27T00:00:00.000Z" },
      provider: ProviderDriverKind.make("cursor"),
      threadId: "thread-1" as never,
      turnId: TurnId.make("turn-1"),
      toolCall: mergeToolCallState(tracked, update.toolCall),
      rawPayload: {},
    });
    return event.type === "item.completed" ? event.payload.status : event.type;
  };

  expect(endsAs(cursorAsk, picked("reject-once"), "completed")).toBe("declined");
  expect(endsAs(agyAsk, picked("deny"), "failed")).toBe("declined");
  expect(endsAs(agyAsk, picked("never"), "completed")).toBe("declined");
  expect(endsAs(cursorAsk, picked("allow-once"), "completed")).toBe("completed");
  expect(endsAs(agyAsk, picked("allow"), "failed")).toBe("failed");
  expect(endsAs(cursorAsk, { outcome: { outcome: "cancelled" } }, "completed")).toBe("completed");
  expect(endsAs(cursorAsk, picked("deny"), "completed")).toBe("completed");
});

// witness: apps/server/src/provider/acp/AcpRuntimeModel.ts | const rejected = isRecord(input.rawOutput) && input.rawOutput.rejected === true; → const rejected = false;
it("AP24: A call its agent reports completed with an output that says it was rejected ends declined, even when no ask of the session named it; breaks: a refused Web Fetch shows as done", () => {
  // Cursor's output for a Web Fetch the agent was refused, as its event log holds it.
  const update = parseSessionUpdateEvent({
    sessionId: "session-1",
    update: {
      sessionUpdate: "tool_call_update",
      toolCallId: "fetch-1",
      kind: "fetch",
      title: "Web fetch",
      status: "completed",
      rawOutput: { rejected: true, reason: "User rejected" },
    },
  }).events.find((event) => event._tag === "ToolCallUpdated");
  if (update?._tag !== "ToolCallUpdated") throw new Error("no tool call update");
  const event = makeAcpToolCallEvent({
    stamp: { eventId: "event-1" as never, createdAt: "2026-11-27T00:00:00.000Z" },
    provider: ProviderDriverKind.make("cursor"),
    threadId: "thread-1" as never,
    turnId: TurnId.make("turn-1"),
    toolCall: mergeToolCallState(undefined, update.toolCall),
    rawPayload: {},
  });
  expect(event.type === "item.completed" ? event.payload.status : event.type).toBe("declined");
});

const decodeV1Notification = Schema.decodeUnknownSync(AcpWireSchema.SessionNotification);
/** agy speaks ACP v1; the client passes these updates of v1 on to the runtime unchanged. */
const decodeWireNotification = (params: unknown) =>
  decodeV1Notification(params) as unknown as EffectAcpSchema.SessionNotification;

interface AskWirePrompt {
  readonly text: string;
  /** The tool calls' names, as the conversation draws them. */
  readonly calls: Array<string | undefined>;
  readonly shown: Array<string>;
  readonly printed: Array<string>;
  asked?: ReadonlyArray<UserInputQuestion> | undefined;
}

/** A recorded agy exchange, prompt by prompt, through the adapter's own reading of each update. */
const replayAskWire = (
  messages: ReadonlyArray<{ readonly from: string; readonly message: unknown }>,
) => {
  const waiting = new Map<string, ReadonlyArray<Omit<UserInputQuestion, "id">>>();
  const prompts: Array<AskWirePrompt> = [];
  for (const { from, message } of messages) {
    const { method, params, result } = message as {
      method?: string;
      params?: { prompt?: ReadonlyArray<{ text: string }> };
      result?: unknown;
    };
    if (from === "client" && method === "session/prompt") {
      const text = params?.prompt?.map((block) => block.text).join("") ?? "";
      prompts.push({ text, calls: [], shown: [], printed: [] });
      continue;
    }
    const prompt = prompts.at(-1)!;
    if (result !== undefined) {
      prompt.asked = antigravityWaitingQuestions(waiting);
      continue;
    }
    if (method !== "session/update") continue;
    const notification = normalizeAntigravitySessionUpdate(decodeWireNotification(params));
    for (const event of parseSessionUpdateEvent(notification).events) {
      if (event._tag === "ToolCallUpdated") {
        noteAntigravityAsk(waiting, event.toolCall);
        prompt.calls.push(normalizeAntigravityToolCall(event.toolCall).title);
      }
      if (event._tag === "ContentDelta") {
        (isAntigravityAskPrint(waiting) ? prompt.printed : prompt.shown).push(event.text);
      }
    }
  }
  return prompts;
};

const goldOrJade = (question: string): UserInputQuestion => ({
  id: "0",
  header: "Question",
  question,
  multiSelect: false,
  allowCustomAnswer: true,
  options: [
    { label: "Gold", description: "" },
    { label: "Jade", description: "" },
  ],
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | if (title?.trim().replace(/^(?:Running |Run )/u, "") !== "ask_question") return undefined; → if (title?.trim() !== "ask_question") return undefined;
it('AP25: An Antigravity question asked with its `ask_question` call reaches the person as that call\'s questions and choices, single or several, open to typed answers, its call drawn as the question tool, and the text agy prints for the waiting question is held back while the agent\'s words after the answer are shown; breaks: the person reads "[1] Gold [2] Jade" as prose under a "No result" row with nothing to press', () => {
  const [asked, answered] = replayAskWire(askWire.recordings.answered.messages);
  expect(asked).toMatchObject({
    asked: [goldOrJade("Which do you choose?")],
    printed: ["\nWhich do you choose?\n- [1] Gold\n- [2] Jade\n"],
    shown: [],
    calls: ["AskUserQuestion", "AskUserQuestion"],
  });
  expect(answered).toMatchObject({
    text: "Jade",
    calls: ["AskUserQuestion"],
    printed: [],
    shown: ["Jade"],
  });
  expect(answered?.asked).toBeUndefined();
  const [skipping] = replayAskWire(askWire.recordings.skipPermissions.messages);
  expect(skipping).toMatchObject({
    asked: [goldOrJade("Which option do you choose?")],
    printed: ["\nWhich option do you choose?\n- [1] Gold\n- [2] Jade\n"],
    shown: [],
  });
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | .join("\n") → .join(", ")
it("AP26: The answer to an Antigravity `ask_question` is the next prompt's text: one question's chosen label or typed words alone, several choices each on its own line, several questions each followed by its answer, and nothing while a question has no answer; breaks: agy takes a joined or empty answer for the person's choice", () => {
  const [asked, answered] = replayAskWire(askWire.recordings.answered.messages);
  expect(antigravityAskAnswer(asked!.asked!, { "0": "Jade" })).toBe(answered!.text);
  const one = [goldOrJade("Which metal?")];
  expect(antigravityAskAnswer(one, { "0": "  Neither: teal, please \n" })).toBe(
    "Neither: teal, please",
  );
  const several: ReadonlyArray<UserInputQuestion> = [
    { ...goldOrJade("Which metals?"), multiSelect: true },
    { ...goldOrJade("Which size?"), id: "1", options: [{ label: "Large", description: "" }] },
  ];
  expect(antigravityAskAnswer(several, { "0": ["Gold", "Jade"], "1": "Large" })).toBe(
    "Which metals?\nGold\nJade\n\nWhich size?\nLarge",
  );
  expect(antigravityAskAnswer(several, { "0": ["Gold"] })).toBeUndefined();
  expect(antigravityAskAnswer(several, { "0": [], "1": "Large" })).toBeUndefined();
  expect(antigravityAskAnswer(one, { "0": "   " })).toBeUndefined();
  expect(antigravityAskAnswer(one, { "0": 3 })).toBeUndefined();
});

// witness: apps/server/src/provider/acp/AcpRuntimeModel.ts | used: upd.used, → used: upd.size,
it("AP-CONTEXTGAUGE: Each context reading an ACP agent sends, as its session opens and after each model call, says how full its context is of its own window; breaks: the meter of an Antigravity or Grok conversation keeps the window of the agent before it", () => {
  const readings = askWire.recordings.answered.messages.flatMap(({ message }) => {
    const { method, params } = message as { method?: string; params?: unknown };
    if (method !== "session/update") return [];
    return parseSessionUpdateEvent(decodeWireNotification(params)).events.flatMap((event) => {
      if (event._tag !== "UsageUpdated") return [];
      const reading = makeAcpContextUsageEvent({
        stamp: { eventId: EventId.make("event-1"), createdAt: "2026-12-11T10:00:00.000Z" },
        provider: ProviderDriverKind.make("antigravity"),
        threadId: ThreadId.make("thread-1"),
        turnId: TurnId.make("turn-1"),
        update: event,
        rawPayload: params,
      });
      return reading?.type === "thread.token-usage.updated" ? [reading.payload.usage] : [];
    });
  });
  expect(readings).toEqual([
    { usedTokens: 0, maxTokens: 1_048_576 },
    { usedTokens: 9525, maxTokens: 1_048_576 },
    { usedTokens: 9586, maxTokens: 1_048_576 },
  ]);
});

// witness: apps/server/src/provider/acp/AcpRuntimeModel.ts | case "fetch": → case "search":
it("AP-SEARCH-KIND: An ACP call of kind search counts as a code search and one of kind fetch as a web search; breaks: a Grok turn's code searches read as web searches", () => {
  const stepOf = (kind: string) =>
    callStep(canonicalItemTypeFromAcpToolKind(kind), { shows: { kind } }, "Search");
  expect({ search: stepOf("search"), fetch: stepOf("fetch") }).toStrictEqual({
    search: "search",
    fetch: "web",
  });
});

/**
 * A spawner whose one child answers each request with the recording's answer to the same method,
 * and the methods it was asked, in order.
 */
const recordedAgentSpawner = (
  messages: ReadonlyArray<{ readonly from: string; readonly message: Record<string, unknown> }>,
) =>
  Effect.gen(function* () {
    const methodOf = new Map(
      messages.flatMap(({ from, message }) =>
        from === "client" && typeof message.method === "string"
          ? [[message.id, message.method]]
          : [],
      ),
    );
    const answerTo = new Map(
      messages.flatMap(({ from, message }) => {
        const method = from === "agent" ? methodOf.get(message.id) : undefined;
        if (method === undefined) return [];
        const { jsonrpc: _jsonrpc, id: _id, ...answer } = message;
        return [[method, answer]];
      }),
    );
    const asked: Array<string> = [];
    const stdout = yield* Queue.unbounded<Uint8Array, Cause.Done>();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let pending = "";
    const stdin = Sink.forEach((chunk: Uint8Array) => {
      pending += decoder.decode(chunk, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      return Effect.forEach(lines, (line) => {
        if (line.trim() === "") return Effect.void;
        const request = JSON.parse(line) as { readonly id?: unknown; readonly method?: unknown };
        if (typeof request.method !== "string" || request.id === undefined) return Effect.void;
        asked.push(request.method);
        const answer = answerTo.get(request.method) ?? {
          error: { code: -32601, message: `Method not found: ${request.method}` },
        };
        const reply = JSON.stringify({ jsonrpc: "2.0", id: request.id, ...answer });
        return Queue.offer(stdout, encoder.encode(`${reply}\n`));
      });
    });
    const exited = Effect.succeed(ChildProcessSpawner.ExitCode(0));
    const spawner = ChildProcessSpawner.make(() =>
      Effect.succeed(
        ChildProcessSpawner.makeHandle({
          pid: ChildProcessSpawner.ProcessId(1),
          exitCode: exited,
          exitStatus: Effect.map(exited, (code) => ({ _tag: "Exited" as const, code })),
          isRunning: Effect.succeed(true),
          kill: () => Queue.end(stdout).pipe(Effect.asVoid),
          unref: Effect.succeed(Effect.void),
          stdin,
          stdout: Stream.fromQueue(stdout),
          stderr: Stream.empty,
          all: Stream.empty,
          getInputFd: () => Sink.drain,
          getOutputFd: () => Stream.empty,
        }),
      ),
    );
    return { spawner, asked } as const;
  });

// witness: apps/server/src/provider/acp/AcpSessionRuntime.ts | const initializeResult = yield* sendInitialize; → const initializeResult = yield* (authenticate === undefined ? sendInitialize : Effect.andThen(authenticate(), sendInitialize));
it.effect(
  'AP-V1SIGNIN: An agent that agrees ACP v1 at initialize, as Antigravity does, is signed in with v1\'s authenticate after initialize answers, and its session starts; breaks: every Antigravity conversation and model refresh fails with "Method not found: auth/login"',
  () =>
    Effect.gen(function* () {
      const { spawner, asked } = yield* recordedAgentSpawner(startWire.recordings.start.messages);
      const started = yield* Effect.gen(function* () {
        const runtime = yield* makeAcpSessionRuntime({
          spawn: { command: "agy", args: ["acp"] },
          cwd: "/var/www",
          clientInfo: { name: "mate", version: "0.0.0" },
          authMethodId: "oauth-personal",
        });
        return yield* runtime.start().pipe(Effect.exit);
      }).pipe(
        Effect.scoped,
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.provide(SecureRandom.layerWebCrypto),
      );
      expect({ started: started._tag, asked }).toEqual({
        started: "Success",
        asked: ["initialize", "authenticate", "session/new"],
      });
    }),
);
