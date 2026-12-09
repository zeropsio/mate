import { MessageId, TurnId } from "@t3tools/contracts";
import type { ComponentProps } from "react";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { DockModel } from "~/components/chat/conversationDock.logic";
import type { TimelineEntry, WorkLogEntry } from "~/session-logic";
import { watchedConversation } from "./conversation.fixtures";

/**
 * A run that answered while the commands it sent to the background run on: each job as it stands,
 * running, finished or failed, and more of them than its card lists straight.
 */
const turnId = TurnId.make("storefront-checks");
const ago = (seconds: number) => new Date(Date.now() - seconds * 1_000).toISOString();
const askAt = ago(320);
const answerAt = ago(140);

function message(id: string, role: "user" | "assistant", at: string, text: string): TimelineEntry {
  return {
    kind: "message",
    id,
    createdAt: at,
    message: {
      id: MessageId.make(id),
      role,
      text,
      turnId,
      streaming: false,
      createdAt: at,
      updatedAt: at,
    },
  };
}

function work(id: string, at: string, fields: Omit<WorkLogEntry, "id" | "createdAt">) {
  return {
    kind: "work",
    id,
    createdAt: at,
    entry: { id, createdAt: at, startedAt: at, turnId, toolCallId: `call-${id}`, ...fields },
  } satisfies TimelineEntry;
}

interface Job {
  readonly id: string;
  readonly words: string;
  readonly code: string;
  /** Seconds ago it was sent. */
  readonly sent: number;
  /** How it ended, seconds ago, and what it reported; running while absent. */
  readonly ended?: { readonly at: number; readonly failed?: string };
}

/** The command that sent it, and, once it ended, the task that reported it. */
function jobEntries(job: Job): TimelineEntry[] {
  const sentAt = ago(job.sent);
  const command = work(job.id, sentAt, {
    label: "Command run",
    tone: "tool",
    itemType: "command_execution",
    command: job.code,
    callInput: { description: job.words },
    toolLifecycleStatus: "completed",
    sentToBackground: `bg-${job.id}`,
    updatedAt: ago(job.sent - 1),
  });
  if (job.ended === undefined) return [command];
  const endedAt = ago(job.ended.at);
  const failed = job.ended.failed;
  return [
    command,
    work(`${job.id}-report`, endedAt, {
      label: job.words,
      toolTitle: job.words,
      tone: "info",
      sourceActivityKind: "task.completed",
      toolLifecycleStatus: failed === undefined ? "completed" : "failed",
      taskId: `bg-${job.id}`,
      taskToolUseId: `call-${job.id}`,
      taskType: "local_bash",
      detail:
        failed === undefined
          ? `Background command "${job.words}" completed (exit code 0)`
          : `Background command "${job.words}" failed with exit code 1\n${failed}`,
      updatedAt: endedAt,
    }),
  ];
}

const CHECKS: Job = {
  id: "checks",
  words: "Run the type check, build and tests",
  code: "pnpm typecheck && pnpm build && pnpm stories:check && pnpm budget",
  sent: 262,
};
const HOME: Job = {
  id: "home",
  words: "Type check the cart branch",
  code: "git worktree add ../home main && pnpm -C ../home typecheck",
  sent: 250,
};
const IMAGE: Job = {
  id: "image",
  words: "Build the image",
  code: "docker build -t storefront .",
  sent: 236,
};
const E2E: Job = {
  id: "e2e",
  words: "Run the end-to-end tests",
  code: "pnpm e2e --project chromium",
  sent: 230,
};
const LOG: Job = {
  id: "log",
  words: "Watch the worker log",
  code: "tail -f logs/worker.log",
  sent: 224,
};

const IMAGE_FAILED =
  'ERROR: failed to solve: process "/bin/sh -c pnpm install --frozen-lockfile" did not complete successfully: exit code: 1';

function conversation(jobs: ReadonlyArray<Job>): {
  readonly kind: "route";
  readonly route: { readonly path: "/conversation"; readonly entry: "/conversation" };
  readonly props: ComponentProps<typeof ConversationTranscript>;
} {
  const entries: TimelineEntry[] = [
    message("checks-ask", "user", askAt, "Make the cart badge count update without a reload."),
    work("read-badge", ago(300), {
      label: "Read File",
      tone: "tool",
      itemType: "dynamic_tool_call",
      detail: 'Read: {"file_path":"src/cart/CartBadge.tsx"}',
      callInput: { filePath: "src/cart/CartBadge.tsx" },
      toolLifecycleStatus: "completed",
    }),
    work("edit-badge", ago(280), {
      label: "File change",
      tone: "tool",
      itemType: "file_change",
      changedFiles: ["src/cart/CartBadge.tsx"],
      callInput: { filePath: "src/cart/CartBadge.tsx" },
      toolLifecycleStatus: "completed",
    }),
    ...jobs.flatMap(jobEntries),
    message(
      "checks-answer",
      "assistant",
      answerAt,
      "The badge now listens to the cart store, so the count changes as items go in. The checks run in the background; I'll say when they are through.",
    ),
  ].toSorted((left, right) => left.createdAt.localeCompare(right.createdAt));
  const running = jobs.filter((job) => job.ended === undefined);
  const afterJobs: DockModel["afterJobs"] =
    running[0] === undefined
      ? null
      : { count: running.length, title: running[0].words, startedAt: ago(running[0].sent) };
  return {
    kind: "route",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      timeline: {
        ...watchedConversation.timeline,
        timeline: {
          ...watchedConversation.timeline.timeline,
          watching: false,
          asker: undefined,
          onOpenAgents: () => undefined,
          timelineEntries: entries,
          latestTurn: { turnId, state: "completed", startedAt: askAt, completedAt: answerAt },
          isWorking: false,
          activeTurnStartedAt: null,
          runningTurnId: null,
          afterTurnWork: afterJobs === null ? null : "working",
          working: {
            operations: [],
            helpers: null,
            tasks: null,
            background: null,
            afterJobs,
            pause: null,
          },
        },
      },
      watcher: undefined,
    },
  };
}

export const backgroundJobStates = {
  "jobs-running": conversation([CHECKS, HOME]),
  "jobs-one-finished": conversation([CHECKS, { ...HOME, ended: { at: 170 } }]),
  "jobs-one-failed": conversation([
    CHECKS,
    { ...HOME, ended: { at: 170 } },
    { ...IMAGE, ended: { at: 150, failed: IMAGE_FAILED } },
  ]),
  "jobs-all-finished": conversation([
    { ...CHECKS, ended: { at: 60 } },
    { ...HOME, ended: { at: 170 } },
  ]),
  "jobs-many": conversation([
    CHECKS,
    { ...HOME, ended: { at: 170 } },
    { ...IMAGE, ended: { at: 150 } },
    E2E,
    { ...LOG, ended: { at: 120 } },
  ]),
};
