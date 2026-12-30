import {
  agentAdmission,
  isZeropsInstanceRunnable,
  resolveZeropsProviderAvailability,
} from "@t3tools/client-runtime/data";
import {
  CommandId,
  CrewHandle,
  EnvironmentId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  ThreadId,
  TurnId,
  ZeropsUserId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { type ComposerSendIds, useComposerDraftStore } from "../../composerDraftStore";
import {
  isQueuedMessageDue,
  queuedSendAttemptIds,
  useQueuedMessageStore,
  type QueuedComposerMessage,
} from "../../queuedMessageStore";
import {
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
} from "../../providerInstances";
import { callBoxOf } from "../../zerops/voice/call/callBox";
import { resolveComposerProviderSelection } from "../ChatView.logic";
import { carryTypedAnswerToDraft } from "./carryTypedAnswer";
import {
  composerSendIds,
  conversationStillRead,
  heldByQuestion,
  queuedSentBy,
  savedSendOf,
  sendRoute,
} from "./conversationSend.logic";
import { leftSendComposer, newConversationHere } from "./leftSend.logic";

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
  followUps: "queue",
  sentBy: "person",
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

// witness: apps/web/src/components/chat/leftSend.logic.ts | draft.promotedTo || input.sendWaits → draft.promotedTo
it("CS-LEFTAUTH: A first send waits for sign-in after the person leaves and uses the admitted login or reports the refusal; breaks: it sends to a signed-out login", () => {
  const draft = { ...thread, threadId, logicalProjectKey: "app" };
  const content = {
    prompt: running.prompt,
    images: [],
    files: [],
    terminalContexts: [],
    reviewComments: [],
  };
  const viewerSubject = ZeropsUserId.make("viewer");
  const first = ProviderInstanceId.make("claudeAgent");
  const second = modelSelection.instanceId;
  const providers = [first, second].map((id): ServerProvider => ({
    instanceId: id,
    driver: ProviderDriverKind.make(id),
    enabled: true,
    installed: true,
    status: "ready",
    version: "1",
    auth: { status: "unknown" },
    checkedAt: createdAt,
    models: [],
    skills: [],
    slashCommands: [],
  }));
  const entries = deriveProviderInstanceEntries(providers);
  const known = (otherReady: boolean) =>
    ({
      state: "known",
      value: {
        available: true,
        agents: (["claude-code", "codex"] as const).map((agentId) => {
          const ready = otherReady && agentId === "codex";
          return {
            agentId,
            credPresent: ready,
            flagOAuth: ready,
            flagToken: false,
            providerAuth: ready ? "authenticated" : "unknown",
            state: ready ? "authorized" : "not-authorized",
            ...(ready ? { authorizedBy: { subject: viewerSubject } } : {}),
          } as const;
        }),
      },
      asOf: { ordinal: 1, atMs: 0 },
      coverage: "complete",
      freshness: { kind: "live" },
    }) as const;
  const cells = [
    [{ state: "reading", sinceMs: 0, attempt: 1 }, "wait"],
    [known(true), "turn"],
    [known(false), "refused"],
  ] as const;
  for (const [read, expected] of cells) {
    const availability = resolveZeropsProviderAvailability({
      entries,
      agentAuth: read,
      viewerSubject,
    });
    const { selectedProviderEntry: entry } = resolveComposerProviderSelection({
      entries,
      candidateInstanceIds: [first],
      threadDriver: null,
      zerops: {
        available: availability !== undefined,
        isAgentRunnable: (id) => isZeropsInstanceRunnable(availability, id),
      },
    });
    const admission = agentAdmission({
      environmentId,
      instanceId: entry?.instanceId ?? first,
      viewerSubject,
      read,
      owner: null,
      providers,
      mateName: "This Mate",
    });
    const fallback = {
      modelSelection: entry
        ? { ...modelSelection, instanceId: entry.instanceId }
        : NO_PROVIDER_MODEL_SELECTION,
      runtimeMode: thread.runtimeMode,
    };
    const facts = { draft, press: undefined, fallback, sendWaits: admission.sendWaits };
    const opens = newConversationHere({ ...facts, listRead: true, listed: false });
    if (expected === "wait") {
      expect(opens).toBeNull();
      continue;
    }
    const route = sendRoute({
      ...running,
      thread: opens ?? undefined,
      phase: "ready",
      isServerThread: false,
      composer: leftSendComposer(content, fallback.modelSelection, providers),
      admission,
    });
    expect(route.kind).toBe(expected);
    if (expected === "turn") expect(opens?.modelSelection.instanceId).toBe(second);
    if (expected === "refused") {
      expect(admission.sendBlockReason).toContain("needs a sign-in");
      expect(route).toMatchObject({ why: admission.sendBlockReason });
    }
  }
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
    },
  });
  expect(route.kind).toBe("refused");
  expect(route).not.toHaveProperty("effect");
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (input.phase === "running" && queues) { → if (!input.isServerThread && input.phase === "running" && queues) {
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

// witness: apps/web/src/components/chat/conversationSend.logic.ts | const queues = queuedMessage ? input.sentBy === "queue" : input.followUps === "queue"; → const queues = queuedMessage ? input.sentBy === "queue" : true;
it("CS7: A follow-up set to steer enters the running turn; breaks: the agent finishes the turn before hearing the correction.", () => {
  expect(sendRoute({ ...running, followUps: "steer" })).toMatchObject({
    kind: "turn",
    message: { outgoingText: "Check the deployment log." },
  });
});

const resent: QueuedComposerMessage = {
  id: "resent",
  prompt: "Check the next service too.",
  createdAt,
  images: [],
  terminalContexts: [],
  reviewComments: [],
  submissionIntent: "foreground",
};

// witness: apps/web/src/components/chat/conversationSend.logic.ts | const queues = queuedMessage ? input.sentBy === "queue" : input.followUps === "queue"; → const queues = queuedMessage ? false : input.followUps === "queue";
it("CS-RESENT: A message whose send was interrupted goes again mid-turn as the Mate's next run, whatever the follow-up setting, and the person's Send now on it steers; breaks: the tab holds it until the turn ends, or it lands late inside the running turn", () => {
  for (const followUps of ["queue", "steer"] as const) {
    expect(sendRoute({ ...running, followUps, queuedMessage: resent, sentBy: "queue" }).kind).toBe(
      "queue",
    );
    expect(sendRoute({ ...running, followUps, queuedMessage: resent, sentBy: "person" }).kind).toBe(
      "turn",
    );
  }
});

// witness: apps/web/src/queuedMessageStore.ts | return message.holdUntilUserAction !== true; → return false;
it("CS-DUE: A message that has not reached the Mate is due at once, mid-turn too, and one the person holds waits for their Send now; breaks: an interrupted send waits in the tab for a tool call or the turn's end, and never goes once the tab closes", () => {
  expect(isQueuedMessageDue(resent)).toBe(true);
  expect(isQueuedMessageDue({ holdUntilUserAction: true })).toBe(false);
});

// witness: apps/web/src/queuedMessageStore.ts | ...(unanswered === undefined ? {} : { sendIds: unanswered }), → ...{},
it("CS-UNANSWERED-IDS: A send its Mate never answered goes on Retry with the ids it had, and one the Mate refused with fresh ones; breaks: Retry lands a message a second time when the Mate had it before the connection broke", () => {
  const ids = { commandId: CommandId.make("command"), messageId: MessageId.make("message") };
  const queue = useQueuedMessageStore.getState();
  const { modelSelection, runtimeMode } = thread;
  const shown = { modelSelection, runtimeMode };
  const settings = { picked: shown, shown };
  queue.holdAtFront("cut", { ...resent, settings }, "No answer.", ids);
  expect(queue.release("cut", resent.id)).toMatchObject({ sendIds: ids, settings });
  // Its Retry goes with what the person picked after the refusal.
  queue.holdAtFront("refused", { ...resent, settings, sendIds: ids }, "Refused.");
  const refused = queue.release("refused", resent.id);
  expect([refused?.sendIds, refused?.settings]).toEqual([undefined, undefined]);
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | input.messagesLoading || (!input.projectKnown && !input.projectsRead) → input.messagesLoading
it("CS-PROJECT-READING: A press waits while the Mate's project is still read, and is told once the read list lacks it; breaks: a message sent right after the page loaded is refused for a project nobody chooses and stays in the composer", () => {
  const read = { messagesLoading: false, projectKnown: false, projectsRead: false };
  expect(conversationStillRead(read)).toBe(true);
  expect(conversationStillRead({ ...read, projectKnown: true })).toBe(false);
  expect(conversationStillRead({ ...read, projectsRead: true })).toBe(false);
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | if (given !== undefined && given.fromCall !== true) → if (given !== undefined)
it("CS-CALLASPRESS: An order of a call, through the box or past unfinished words in it, carries field by field what a press on Send carries: route, words, model and mode, what it is about, and what is saved until it lands; breaks: Ask to change loses its Draft, or a closed page loses the order", () => {
  const text = "Zmenši nadpis.";
  const about = { kind: "change", appId: "app-1", number: 7 } as const;
  const target = { environmentId, threadId };
  const drafts = useComposerDraftStore.getState();
  const after = {
    id: MessageId.make("before"),
    role: "user" as const,
    text: "Dřív.",
    turnId: TurnId.make("turn-1"),
    createdAt,
    updatedAt: createdAt,
    streaming: false,
  };
  const atWork: Input = { ...running, thread: { ...thread, messages: [after] } };
  drafts.aimComposer(target, about);
  const aim = drafts.getComposerAim(target);
  const mint = (id: string): ComposerSendIds => ({
    commandId: CommandId.make(`command-${id}`),
    messageId: MessageId.make(id),
  });
  const messageOf = (route: ReturnType<typeof sendRoute>) => {
    if (route.kind !== "queue" && route.kind !== "turn") throw new Error(route.kind);
    return route.message;
  };
  const idsOf = (given: ComposerSendIds | undefined) =>
    composerSendIds({ given, aim, mint: () => mint("pressed") });
  const beside = ({ commandId: _c, messageId: _m, fromCall: _f, ...rest }: ComposerSendIds) => rest;

  drafts.setPrompt(target, "rozepsané");
  const box = callBoxOf(target, environmentId, threadId, {
    stop: async () => true,
    answer: async () => true,
    taken: () => false,
    settings: () => undefined,
  });
  box.sendPast(text, "call-a");
  const queued = Object.values(useQueuedMessageStore.getState().queuesByThreadKey)
    .flat()
    .find(({ prompt }) => prompt === text)!;
  expect(drafts.getComposerDraft(target)?.prompt).toBe("rozepsané");

  for (const followUps of ["queue", "steer"] as const) {
    const route = sendRoute({ ...atWork, followUps, prompt: text });
    const pressed = idsOf(undefined);
    expect(beside(pressed.ids)).toEqual({ about: aim });

    const through = idsOf({ ...mint("call-b"), fromCall: true });
    expect(through.ids.messageId).toBe("call-b");
    expect(beside(through.ids)).toEqual(beside(pressed.ids));
    expect(through.aimed).toBe(pressed.aimed);

    const past = sendRoute({
      ...atWork,
      followUps,
      prompt: "rozepsané",
      queuedMessage: queued,
      sentBy: queuedSentBy(queued, followUps),
    });
    expect(past).toEqual(route);
    const pastIds = queuedSendAttemptIds({
      given: undefined,
      message: queued,
      mint: () => mint("never"),
    });
    expect(beside(pastIds)).toEqual(beside(pressed.ids));
    // The same aim, not one that reads the same: as it lands, the box's is over.
    expect(queued.about).toBe(aim);

    const saved = useComposerDraftStore.getState().getComposerDraft(target)?.pendingSends ?? [];
    expect(queued.savedSend).toBe(pastIds.messageId);
    // Saved, and in nobody's way: the box's own Send is free.
    expect(saved).toEqual([
      { ...savedSendOf(messageOf(route), pastIds.messageId, [], { about: aim }), phase: "failed" },
    ]);
  }
  // The store is one for every test file: nothing of this one stays in it.
  useQueuedMessageStore.setState({ queuesByThreadKey: {} });
  drafts.clearComposerContent(target);
});

// witness: apps/web/src/components/chat/carryTypedAnswer.ts | typed.reduce<string> → typed.slice(0, 1).reduce<string>
it("CS-DISMISSTYPED: Dismissing a question keeps every typed part after the conversation's existing draft", () => {
  const target = { environmentId, threadId };
  const drafts = useComposerDraftStore.getState();
  for (const { prompt, typed, expected } of [
    { prompt: "", typed: ["Later"], expected: "Later" },
    { prompt: "Keep", typed: [undefined, "  "], expected: "Keep" },
    {
      prompt: "Keep",
      typed: [undefined, "First", "  ", "Second"],
      expected: "Keep\n\nFirst\n\nSecond",
    },
  ]) {
    drafts.setPrompt(target, prompt);
    carryTypedAnswerToDraft(target, ...typed);
    expect(drafts.getComposerDraft(target)?.prompt).toBe(expected);
  }
  drafts.clearComposerContent(target);
});

// witness: apps/web/src/components/chat/conversationSend.logic.ts | questionStopsWork || !fromCall → true
it("CS-CALLBESIDE: An order said on a call goes beside a question the work does not wait on; what is typed answers it first", () => {
  expect(heldByQuestion(true, true, false)).toBe(false);
  expect(heldByQuestion(true, true, true)).toBe(true);
  expect(heldByQuestion(false, true, false)).toBe(true);
  expect(heldByQuestion(false, false, false)).toBe(false);
});
