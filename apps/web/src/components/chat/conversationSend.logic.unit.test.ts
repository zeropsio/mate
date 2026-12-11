import {
  CrewHandle,
  EnvironmentId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { sendRoute } from "./conversationSend.logic";

type Input = Parameters<typeof sendRoute>[0];

const environmentId = EnvironmentId.make("mate");
const threadId = ThreadId.make("conversation");
const projectId = ProjectId.make("project");
const createdAt = "2026-12-01T10:00:00.000Z";
const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "test-model" };
const thread: NonNullable<Input["thread"]> = {
  id: threadId,
  projectId,
  environmentId,
  title: "Conversation",
  modelSelection,
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: "main",
  worktreePath: null,
  latestTurn: null,
  createdAt,
  updatedAt: createdAt,
  archivedAt: null,
  settledAt: null,
  settledOverride: null,
  deletedAt: null,
  messages: [],
  proposedPlans: [],
  activities: [],
  session: {
    threadId,
    status: "running",
    providerName: "codex",
    runtimeMode: "full-access",
    activeTurnId: null,
    lastError: null,
    updatedAt: createdAt,
  },
};

const running: Input = {
  prompt: "Check the deployment log.",
  hasNonPromptContent: false,
  usageLimitsOffered: true,
  thread,
  crew: undefined,
  project: { id: projectId, environmentId, workspaceRoot: "/workspace" },
  composer: {
    providerAvailable: true,
    selectedProvider: ProviderDriverKind.make("codex"),
    selectedModel: "test-model",
    selectedProviderModels: [],
    selectedModelSelection: modelSelection,
    selectedPromptEffort: null,
    images: [],
    files: [],
    terminalContexts: [],
    reviewComments: [],
  },
  queuedMessage: undefined,
  conversationBusy: false,
  pendingSend: false,
  environmentUnavailable: false,
  linkNoticeSpeaks: false,
  pendingQuestion: false,
  mateName: undefined,
  admission: { canSend: true, sendBlockReason: null },
  isServerThread: true,
  phase: "running",
  followUpBehavior: "queue",
};

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (input.usageLimitsOffered && isUsageLimitsCommand(input.prompt)) → if (input.usageLimitsOffered && !input.conversationBusy && isUsageLimitsCommand(input.prompt))
it("CS1: A standalone usage command opens the usage panel while the conversation is busy; breaks: the composer silently refuses access to usage during a send.", () => {
  expect(sendRoute({ ...running, prompt: "/usage-limits", conversationBusy: true }).kind).toBe(
    "local-command",
  );
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (isStandaloneMcpCommand(input.prompt)) → if (input.admission.canSend && isStandaloneMcpCommand(input.prompt))
it("CS2: A standalone MCP command opens the conversation’s Tools even without turn admission; breaks: the person cannot reach their tools while their Mate waits to sign in.", () => {
  expect(
    sendRoute({
      ...running,
      prompt: "/mcp",
      admission: { canSend: false, sendBlockReason: "Sign in first." },
    }).kind,
  ).toBe("mcp");
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | composer.selectedProvider === "codex" && → input.phase !== "running" && composer.selectedProvider === "codex" &&
it("CS3: A Codex feedback command with a session sends its reason as feedback during a run; breaks: private feedback goes to the conversation instead.", () => {
  expect(sendRoute({ ...running, prompt: "/feedback The review was incomplete." })).toMatchObject({
    kind: "feedback",
    threadId,
    command: { reason: "The review was incomplete." },
  });
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | queuedMessage ? undefined : { kind: "advance-question" } → !queuedMessage ? undefined : { kind: "advance-question" }
it("CS4: A queued replay leaves an unanswered question untouched; breaks: the replay advances the person's question without their answer.", () => {
  const route = sendRoute({
    ...running,
    pendingQuestion: true,
    queuedMessage: {
      id: "queued-ask",
      prompt: "Check the next service too.",
      createdAt,
      images: [],
      terminalContexts: [],
      reviewComments: [],
      submissionIntent: "foreground",
      queuedAfterToolActivityId: null,
    },
  });
  expect(route.kind).toBe("refused");
  expect(route).not.toHaveProperty("effect");
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (!queuedMessage && input.phase === "running" && input.followUpBehavior === "queue") { → if (!queuedMessage && !input.isServerThread && input.phase === "running" && input.followUpBehavior === "queue") {
it("CS5: A follow-up set to queue enters the Mate's queue while a turn is running; breaks: new work goes into the running turn instead of waiting.", () => {
  expect(sendRoute(running)).toMatchObject({
    kind: "queue",
    message: { outgoingText: "Check the deployment log." },
  });
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (command !== null) return { kind: "crew", message, command }; → if (command !== null && input.phase !== "running") return { kind: "crew", message, command };
it("CS6: A message to a working crewmate goes to the crew engine under that crewmate's handle; breaks: the chat bypasses the crew's task and turn admission.", () => {
  const handle = CrewHandle.make("reviewer");
  expect(
    sendRoute({ ...running, crew: { crew: "crew", crewmate: handle, stint: 1 } }),
  ).toMatchObject({
    kind: "crew",
    command: { _tag: "message", handle, text: "Check the deployment log." },
  });
});

// witness: apps/web/src/components/zerops/crew/crewComposerSend.ts |     crewId: origin.crew, →     crewId: "main",
it("CS-CREWNAMED: A crewmate's message goes to the crew its conversation works for, by name; breaks: a message in a second crew's crewmate's chat reaches the Mate's first crew and is refused, the text left in the composer.", () => {
  const handle = CrewHandle.make("bram");
  expect(
    sendRoute({ ...running, crew: { crew: "crew2", crewmate: handle, stint: 1 } }),
  ).toMatchObject({ kind: "crew", command: { _tag: "message", crewId: "crew2", handle } });
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (!queuedMessage && input.phase === "running" && input.followUpBehavior === "queue") { → if (!queuedMessage && input.phase === "running") {
it("CS7: A follow-up set to steer enters the running turn; breaks: the agent finishes the turn before hearing the correction.", () => {
  expect(sendRoute({ ...running, followUpBehavior: "steer" })).toMatchObject({
    kind: "turn",
    message: { outgoingText: "Check the deployment log." },
  });
});
