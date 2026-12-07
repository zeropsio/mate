import { MessageId, TurnId } from "@t3tools/contracts";
import type { ComponentProps } from "react";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { DockHelpersLine, DockModel } from "~/components/chat/conversationDock.logic";
import type { TimelineEntry } from "~/session-logic";
import { thread, watchedConversation } from "./conversation.fixtures";

const turnId = TurnId.make("payment-helpers");
const ago = (seconds: number) => new Date(Date.now() - seconds * 1_000).toISOString();
const turnStartedAt = ago(180);
const askAt = ago(185);
const answerAt = ago(56);
const entries: TimelineEntry[] = [
  {
    kind: "message",
    id: "payments-ask",
    createdAt: askAt,
    message: {
      id: MessageId.make("payments-ask"),
      role: "user",
      text: "Add card payments to the checkout, with tests.",
      turnId,
      streaming: false,
      createdAt: askAt,
      updatedAt: askAt,
    },
  },
  {
    kind: "message",
    id: "payments-answer",
    createdAt: answerAt,
    message: {
      id: MessageId.make("payments-answer"),
      role: "assistant",
      text: "Card payments are in the checkout. The tests and the migration check are still running.",
      turnId,
      streaming: false,
      createdAt: answerAt,
      updatedAt: answerAt,
    },
  },
];

const running: DockHelpersLine = {
  count: 1,
  waiting: 0,
  waitsOn: null,
  failed: 0,
  cutOff: 0,
  done: false,
  names: ["Research the payments API"],
  helperIds: ["research"],
  helperId: "research",
  rowId: "research",
  clock: { startedAt: ago(48), endedAt: null },
  away: false,
};

const waiting: DockHelpersLine = {
  ...running,
  count: 3,
  waiting: 1,
  names: ["Write the tests"],
  helperIds: ["tests", "migration", "research"],
  helperId: "tests",
  rowId: "tests",
  clock: null,
};

const tasks: DockModel["tasks"] = {
  done: 2,
  steps: [
    { step: "Read the checkout", status: "completed" },
    { step: "Add the callback", status: "completed" },
    { step: "Check the migration", status: "inProgress" },
    { step: "Write the tests", status: "pending" },
    { step: "Run the suite", status: "pending" },
  ],
};

function transcript(
  helpers: DockHelpersLine,
  isWorking: boolean,
  afterJobs: DockModel["afterJobs"] = null,
): {
  readonly kind: "route";
  readonly route: { readonly path: "/conversation"; readonly entry: "/conversation" };
  readonly props: ComponentProps<typeof ConversationTranscript>;
} {
  const watching = helpers.waitsOn !== null;
  // The transcript reads the conversation route's search, so each state mounts on that route.
  return {
    kind: "route",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      timeline: {
        ...watchedConversation.timeline,
        timeline: {
          ...watchedConversation.timeline.timeline,
          watching,
          onOpenAgents: () => undefined,
          timelineEntries: isWorking ? entries.slice(0, 1) : entries,
          latestTurn: {
            turnId,
            state: isWorking ? "running" : "completed",
            startedAt: turnStartedAt,
            completedAt: isWorking ? null : answerAt,
          },
          isWorking,
          activeTurnStartedAt: isWorking ? turnStartedAt : null,
          runningTurnId: isWorking ? turnId : null,
          afterTurnWork: afterJobs === null ? null : "working",
          working: {
            operations: [],
            helpers,
            tasks: isWorking ? tasks : null,
            background: null,
            afterJobs,
            pause: null,
          },
        },
      },
      watcher: watching
        ? {
            environmentId: thread.environmentId,
            mateName: "Amos",
            ownerName: helpers.waitsOn ?? undefined,
            pendingApprovals: [],
            pendingUserInputs: [],
          }
        : undefined,
    },
  };
}

export const helperTrayStates = {
  "helpers-running": transcript(running, true),
  "helpers-after-turn": transcript({ ...waiting, failed: 1, names: [], helperId: null }, false, {
    count: 2,
    title: "Build the image",
    startedAt: ago(60),
  }),
  "helpers-waiting": transcript(waiting, false),
  "helpers-watched": transcript({ ...waiting, waitsOn: "Jonah" }, false),
  "helpers-many": transcript(
    {
      ...waiting,
      count: 30,
      waiting: 2,
      failed: 1,
      names: [],
      helperIds: Array.from({ length: 30 }, (_, index) => `helper-${index + 1}`),
      helperId: null,
    },
    true,
  ),
  "helpers-done": transcript(
    {
      ...running,
      count: 3,
      done: true,
      names: [],
      helperIds: ["tests", "migration", "research"],
      helperId: null,
      clock: { startedAt: ago(155), endedAt: ago(21) },
    },
    true,
  ),
};
