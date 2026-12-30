import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ProviderInstanceId,
  type RuntimeMode,
  ThreadId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import { HELD_SEND_WAIT_MS } from "../../composerHeldSends";
import {
  LEFT_SEND_WHY,
  leftQueuedStep,
  leftQueuedTurn,
  leftSendSettings,
  leftSendStep,
  newConversationHere,
  settingsChange,
} from "./leftSend.logic";

type Facts = Parameters<typeof leftSendStep>[0];
type Route = NonNullable<Facts["route"]>;
const route = (kind: Route["kind"], why = "") => ({ kind, why }) as unknown as Route;
const READY: Facts = {
  readOnly: false,
  uploadFailed: false,
  pictureFailed: false,
  attachmentsWait: false,
  route: route("turn"),
  question: false,
  unreadMs: 0,
  agentWaits: false,
};

// The table of the decision: a send whose person left, in every state its conversation can stand in.
const CELLS: ReadonlyArray<readonly [state: string, facts: Partial<Facts>, end: string]> = [
  ["its conversation is read, nothing runs", {}, "go"],
  ["a run is at work", { route: route("queue") }, "go"],
  ["it is a crewmate's conversation", { route: route("crew") }, "go"],
  ["the link or the conversation is on its way", { route: null }, "wait"],
  [
    "still not read after a minute",
    { route: null, unreadMs: HELD_SEND_WAIT_MS + 1 },
    LEFT_SEND_WHY.late,
  ],
  [
    "its agent's sign-in is still read after a minute",
    { route: null, unreadMs: HELD_SEND_WAIT_MS + 1, agentWaits: true },
    LEFT_SEND_WHY.held,
  ],
  ["a picture is still uploading", { attachmentsWait: true }, "wait"],
  ["a picture did not upload", { uploadFailed: true }, LEFT_SEND_WHY.upload],
  ["a picture's crop failed", { pictureFailed: true }, LEFT_SEND_WHY.picture],
  [
    "the Mate asks something",
    { route: route("refused", "Answer first."), question: true },
    "Answer first.",
  ],
  [
    "it asks while a picture uploads",
    { route: route("refused", "Answer first."), question: true, attachmentsWait: true },
    "Answer first.",
  ],
  ["the Mate cannot take it", { route: route("refused", "Signed out.") }, "Signed out."],
  ["the reader may not write to it", { readOnly: true, route: null }, LEFT_SEND_WHY["read-only"]],
  ["the words are the composer's own command", { route: route("mcp") }, LEFT_SEND_WHY.command],
];

// witness: apps/web/src/components/chat/leftSend.logic.ts | input.agentWaits ? LEFT_SEND_WHY.held : LEFT_SEND_WHY.late → LEFT_SEND_WHY.late
it("CS-LEFTSENDSTATES: A send whose person left goes, waits, or is given back with why, one answer in each state; breaks: it is lost unsaid, or answers a question nobody saw", () => {
  const said = (step: ReturnType<typeof leftSendStep>) =>
    typeof step === "string" ? step : step.back;
  expect(
    CELLS.map(([state, facts]) => `${state}: ${said(leftSendStep({ ...READY, ...facts }))}`),
  ).toEqual(CELLS.map(([state, , end]) => `${state}: ${end}`));
});

const model = (name: string) => ({
  instanceId: ProviderInstanceId.make("claudeAgent"),
  model: name,
});
const settings = (name: string, runtimeMode: RuntimeMode) => ({
  modelSelection: model(name),
  runtimeMode,
});
const OPUS_FULL = settings("opus", "full-access");

// witness: apps/web/src/components/chat/leftSend.logic.ts | runtimeMode: shown.runtimeMode === runtimeMode ? picked.runtimeMode : runtimeMode, → runtimeMode: picked.runtimeMode,
it("CS-LEFTSENDSETTINGS: A late send goes with what its person changed at the press, and otherwise with the conversation's model and mode of now; breaks: it puts Full access back over the Supervised chosen on another device", () => {
  const supervised = settings("opus", "approval-required");
  const press = (picked: typeof OPUS_FULL) => ({ picked, shown: OPUS_FULL });
  const cells = [
    ["nothing changed, nothing since", press(OPUS_FULL), OPUS_FULL, OPUS_FULL, undefined],
    ["nothing changed, Supervised since", press(OPUS_FULL), supervised, supervised, undefined],
    [
      "both changed at the press",
      press(settings("sonnet", "approval-required")),
      OPUS_FULL,
      settings("sonnet", "approval-required"),
      settings("sonnet", "approval-required"),
    ],
    [
      "the model changed at the press, Supervised since",
      press(settings("sonnet", "full-access")),
      supervised,
      settings("sonnet", "approval-required"),
      { modelSelection: model("sonnet") },
    ],
    [
      "the model changed at the press, and to another since",
      press(settings("sonnet", "full-access")),
      settings("haiku", "full-access"),
      settings("haiku", "full-access"),
      undefined,
    ],
    ["its press kept none", undefined, supervised, supervised, undefined],
  ] as const;
  expect(
    cells.map(([state, pressed, thread]) => {
      const goes = leftSendSettings(pressed, thread);
      return [state, goes, settingsChange(goes, thread)];
    }),
  ).toEqual(cells.map(([state, , , goes, change]) => [state, goes, change]));
});

// witness: apps/web/src/composerDraftStore.ts | if (current?.runtimeMode !== conversationMode) return; → if (current !== undefined) return;
it("CS-PICKTAKEN: A mode picked in the composer is a pick only until its conversation has it: Supervised chosen elsewhere after that holds; breaks: the old pick stays in the draft, and the next message puts Full access back", () => {
  const thread = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("pick-taken"));
  const drafts = useComposerDraftStore.getState();
  // What the composer goes with where the conversation stands in `mode`, as its page reads it.
  const goes = (mode: "full-access" | "approval-required") => {
    drafts.settleRuntimeMode(thread, mode);
    const picked = useComposerDraftStore.getState().getComposerDraft(thread)?.runtimeMode ?? mode;
    const now = settings("opus", mode);
    return leftSendSettings({ picked: settings("opus", picked), shown: now }, now).runtimeMode;
  };
  drafts.setRuntimeMode(thread, "full-access");
  expect(goes("approval-required")).toBe("full-access");
  expect(goes("full-access")).toBe("full-access");
  expect(goes("approval-required")).toBe("approval-required");
});

const words = { trimmedPrompt: "Fix it", images: [], files: [], terminalContexts: [] };
const queuedTurn = (more: Partial<Parameters<typeof leftQueuedTurn>[0]>) =>
  leftQueuedTurn({
    message: {},
    ids: { commandId: CommandId.make("c"), messageId: MessageId.make("m") },
    going: { kind: "turn", message: words } as never,
    thread: { id: ThreadId.make("t"), ...OPUS_FULL },
    fresh: null,
    createdAt: "2026-12-30T00:00:00.000Z",
    ...more,
  });

// witness: apps/web/src/components/chat/leftSend.logic.ts | const changed = settingsChange(settings, thread); → const changed = settings;
it("CS-LEFTQUEUEDTURN: A message that goes again from another chat changes no setting its person did not, and the Mate has heard what it was first told with; breaks: a mode chosen elsewhere is overwritten, or the next message says the same notes again", () => {
  const vaultChanges = [{ key: "TOKEN" }] as never;
  const message = {
    agentNotes: ["The app moved."],
    vaultChanges,
    settings: { picked: OPUS_FULL, shown: OPUS_FULL },
  };
  const { turn, told } = queuedTurn({
    message,
    thread: { id: ThreadId.make("t"), ...settings("opus", "approval-required") },
  });
  expect(turn).toMatchObject({ runtimeMode: "approval-required", agentNotes: message.agentNotes });
  expect("changed" in turn).toBe(false);
  expect(told).toEqual({ notes: message.agentNotes, vaultChanges });
  // One said on a call was told nothing yet.
  const fresh = { agentNotes: ["The app stands."], vaultChanges: [] };
  expect(queuedTurn({ fresh }).told).toEqual({ notes: fresh.agentNotes, vaultChanges: [] });
});

// witness: apps/web/src/components/chat/leftSend.logic.ts | fromPanel: ids.fromPanel === true, → fromPanel: false,
it("CS-LEFTQUEUEDPANEL: A page's ask that goes again from another chat is never the menu's line; breaks: the menu shows a request a page wrote as the person's own words", () => {
  const ids = { commandId: CommandId.make("c"), messageId: MessageId.make("m") };
  expect(queuedTurn({ ids }).sentAsk?.text).toBe("Fix it");
  expect(queuedTurn({ ids: { ...ids, fromPanel: true } }).sentAsk).toBeNull();
});

// witness: apps/web/src/components/chat/leftSend.logic.ts | input.blocked || input.nowMs < (input.againAt ?? 0) → input.blocked
it("CS-LEFTQUEUEDSTEP: A message that goes again by itself while its person is elsewhere waits for its time, its Mate, what the Mate asks and its attachments, and a crew's waits for its page; breaks: it never goes, answers a question nobody saw, or a crew's lead reads it twice", () => {
  const ready: Parameters<typeof leftQueuedStep>[0] = {
    againAt: 10,
    nowMs: 10,
    blocked: false,
    uploadFailed: false,
    attachmentsWait: false,
    route: route("turn"),
  };
  const cells: ReadonlyArray<readonly [Partial<typeof ready>, ReturnType<typeof leftQueuedStep>]> =
    [
      [{}, "go"],
      [{ route: route("queue"), againAt: undefined }, "go"],
      [{ nowMs: 9 }, "wait"],
      [{ route: null }, "wait"],
      [{ route: route("crew") }, "wait"],
      [{ route: route("refused", "Signed out.") }, "wait"],
      [{ blocked: true }, "wait"],
      [{ attachmentsWait: true }, "wait"],
      [{ uploadFailed: true, attachmentsWait: true }, "upload-failed"],
    ];
  expect(cells.map(([facts]) => leftQueuedStep({ ...ready, ...facts }))).toEqual(
    cells.map(([, step]) => step),
  );
});

const firstDraft = {
  threadId: ThreadId.make("reserved"),
  environmentId: EnvironmentId.make("env"),
  projectId: ProjectId.make("app"),
  logicalProjectKey: "app",
  createdAt: "2026-12-30T10:00:00.000Z",
  runtimeMode: "full-access" as const,
  branch: "main",
  worktreePath: null,
};

// witness: apps/web/src/components/chat/leftSend.logic.ts | press?.picked ?? input.fallback → press?.picked
it("CS-LEFTHELD: A first send held while connecting opens its draft after the person leaves; breaks: the words wait for another press", () => {
  const draft = firstDraft;
  const fallback = settings("small", "approval-required");
  const cells = [
    [false, false, undefined, null],
    [true, true, undefined, null],
    [true, false, undefined, fallback],
    [true, false, { picked: OPUS_FULL, shown: fallback }, OPUS_FULL],
  ] as const;
  const ids = { commandId: CommandId.make("send"), messageId: MessageId.make("first") };
  for (const [listRead, listed, press, expected] of cells) {
    const facts = { draft, press, fallback, listRead, listed };
    const thread = newConversationHere(facts);
    if (expected === null) {
      expect(thread).toBeNull();
      continue;
    }
    expect(thread).toMatchObject({ id: draft.threadId, ...expected });
    if (thread === null) continue;
    const { turn, sentAsk } = queuedTurn({ ids, thread, opens: thread });
    expect(turn).toMatchObject({
      commandId: ids.commandId,
      threadId: draft.threadId,
      bootstrap: { createThread: { projectId: draft.projectId, ...expected } },
    });
    expect(sentAsk).toMatchObject({ threadId: draft.threadId, messageId: ids.messageId });
  }
});

// witness: apps/web/src/components/chat/leftSend.logic.ts | if (!input.listRead || input.listed || → if (input.listed ||
it("CS-LEFTFIRST: The first message of a new conversation goes again from another chat and opens the conversation as its page would, with the model and mode of its press, once its Mate's list says it does not have it; breaks: it says it sends itself and waits for good", () => {
  const draft = firstDraft;
  const picked = settings("sonnet", "approval-required");
  const facts: Parameters<typeof newConversationHere>[0] = {
    draft,
    press: { picked, shown: OPUS_FULL },
    listRead: true,
    listed: false,
  };
  const waits: ReadonlyArray<readonly [string, Partial<typeof facts>]> = [
    ["its Mate's list is not read", { listRead: false }],
    ["its Mate has it", { listed: true }],
    ["this browser holds no such draft", { draft: null }],
    [
      "its Mate took it, and lists it soon",
      { draft: { ...draft, promotedTo: scopeThreadRef(draft.environmentId, draft.threadId) } },
    ],
    ["it is no message that goes again", { press: undefined }],
  ];
  expect(waits.filter(([, more]) => newConversationHere({ ...facts, ...more }) !== null)).toEqual(
    [],
  );

  const thread = newConversationHere(facts);
  if (thread === null) throw new Error("the new conversation does not open");
  const message = { settings: { picked, shown: OPUS_FULL } };
  const { turn } = queuedTurn({ message, thread, opens: thread });
  expect(turn).toMatchObject({ threadId: draft.threadId, ...picked });
  expect("changed" in turn).toBe(false);
  expect(turn.bootstrap?.createThread).toEqual({
    projectId: "app",
    title: turn.titleSeed,
    ...picked,
    interactionMode: "default",
    branch: "main",
    worktreePath: null,
    createdAt: draft.createdAt,
  });
  expect("bootstrap" in queuedTurn({}).turn).toBe(false);
});
