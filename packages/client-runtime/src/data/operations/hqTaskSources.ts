/**
 * The settings' writes for where automated Mates take tasks from besides GitHub — the
 * organization's Slack app and Discord application, an application's channel on each, its
 * webhooks and schedules, and the limits on each task — which HQ answers at once. A token or a
 * signing secret is never part of the recorded intent: it goes to the executor alone
 * (`makeTaskSourceSettings`). Each shows done once a read of its setting started after HQ's
 * answer lands (`taskSourceSetting`). The organization's GitHub app is made and forgotten the same
 * way: the manifest HQ answers goes back to the screen that asked for it alone, never into a
 * record, since it binds GitHub's return to that one request.
 *
 * @module data/operations/hqTaskSources
 */
import type {
  HqEditTaskRequest,
  HqPlanTasksRequest,
  HqPutTaskRequest,
  HqScheduleRequest,
  HqTaskApproval,
  HqTaskLimitsRequest,
  HqTakeTaskRequest,
} from "@t3tools/shared/hqIntake";
import type { TaskSourceSetting } from "../families/hqTaskSources.ts";
import * as Schema from "effect/Schema";
import { boardRefusal } from "./boardRefusal.ts";
import type { OperationKind } from "./kind.ts";

/** A write, by what it changes; the setting it is read back in is `taskSourceWriteSetting`'s. */
export type TaskSourceWrite =
  /** The bot token and signing secret go to the executor alone. */
  | { readonly kind: "slack-connect" }
  /** `seen` of a disconnect: `connectedAt` of the connection the page showed. */
  | { readonly kind: "slack-disconnect"; readonly seen: string }
  /** The bot token goes to the executor alone; the id and the public key are not secret. */
  | { readonly kind: "discord-connect"; readonly applicationId: string; readonly publicKey: string }
  | { readonly kind: "discord-disconnect"; readonly seen: string }
  /** An application's channel; Discord's with which of its tasks wait for approval, absent keeping its own. */
  | {
      readonly kind: "channel";
      readonly source: "slack" | "discord";
      readonly channelId: string;
      readonly approval?: HqTaskApproval;
    }
  /** `seen`: the channel's id the page showed. */
  | {
      readonly kind: "channel-stop";
      readonly source: "slack" | "discord";
      readonly seen: string;
    }
  | { readonly kind: "webhook-make"; readonly name: string }
  | { readonly kind: "webhook-delete"; readonly webhookId: string }
  | { readonly kind: "schedule-make"; readonly request: HqScheduleRequest }
  | { readonly kind: "schedule-adopt"; readonly scheduleId: string; readonly basis: "1" }
  | { readonly kind: "schedule-delete"; readonly scheduleId: string }
  | { readonly kind: "task-limits"; readonly limits: HqTaskLimitsRequest }
  /** One of an application's tasks stopped from its board. */
  | { readonly kind: "task-stop"; readonly taskId: string }
  /**
   * A person's Put on board from a conversation, pressed on `card` (a board ask's request id, or
   * the composer's): HQ's answer, the task the card stands for, goes back to the card (`putTask`). A New task's
   * `pictures` are kept first, in order, each written into the brief where its label stands
   * (`briefWithPictures`); one that is not kept puts nothing.
   */
  | {
      readonly kind: "task-put";
      readonly card: string;
      readonly request: HqPutTaskRequest;
      readonly pictures?: ReadonlyArray<Blob>;
    }
  /**
   * A person's plan from a conversation, pressed on `card` (a board ask's request id), all or
   * nothing: HQ's answer, the plan's tasks in order, goes back to the card (`planTasks`). The
   * request id goes in at send (`boardPutRequestId`), never in the record.
   */
  | {
      readonly kind: "task-plan";
      readonly card: string;
      readonly request: Omit<HqPlanTasksRequest, "requestId">;
    }
  /** One of a held task's needs dropped by its putter or an owner or admin. */
  | {
      readonly kind: "task-need-drop";
      readonly taskId: string;
      readonly neededId: string;
      readonly wordsMark?: string | undefined;
    }
  /** A person's put's title or brief changed by its putter or an owner or admin. */
  | { readonly kind: "task-edit"; readonly taskId: string; readonly request: HqEditTaskRequest }
  /**
   * A queued task taken for one of the person's own Mates; `crew`: onto that Mate's crew, which the
   * Mate starts on it itself (`HqTakeTaskRequest.crew`).
   */
  | {
      readonly kind: "task-take";
      readonly taskId: string;
      readonly mateProjectId: string;
      readonly crew?: HqTakeTaskRequest["crew"];
      readonly wordsMark?: string | undefined;
    }
  /** A taken task given back to the queue; `basis`: HQ's mark of the hold read (`HqAppTask.basis`). */
  | { readonly kind: "task-release"; readonly taskId: string; readonly basis?: string | undefined }
  /** A taken task marked done by its taker. */
  | { readonly kind: "task-done"; readonly taskId: string; readonly basis?: string | undefined }
  /**
   * A task held for approval accepted by an Owner or Admin (HQ's `approve` ask): it is queued.
   * `wordsMark`: HQ's mark of the words the person read (`HqAppTask.wordsMark`).
   */
  | {
      readonly kind: "task-approve";
      readonly taskId: string;
      readonly wordsMark?: string | undefined;
    }
  /** A task held for approval dismissed by an Owner or Admin: it ends stopped. */
  | {
      readonly kind: "task-dismiss";
      readonly taskId: string;
      readonly wordsMark?: string | undefined;
    }
  /** A failed standalone task's Mate asked by its putter to try it again (HQ's `retry` ask). */
  | { readonly kind: "task-retry"; readonly taskId: string; readonly basis?: string | undefined }
  /** The reader's answer to an open task question HQ addresses to them (an `answer` in `asks`). */
  | {
      readonly kind: "task-message";
      readonly taskId: string;
      readonly askedAt: string;
      /** HQ's mark of the question the reader saw (`HqAppTask.basis`). */
      readonly basis?: string | undefined;
      readonly text: string;
    }
  /** HQ's manifest for the app goes to the screen that asked, never into the record. */
  | {
      readonly kind: "github-manifest";
      /** The GitHub organization to own it; `null`: the person's own account. */
      readonly owner: string | null;
      readonly name: string;
      readonly returnTo: string;
    }
  /** HQ forgets one of the organization's apps and its installations. */
  | { readonly kind: "github-forget"; readonly githubAppId: number }
  /** HQ's install link goes to the screen that asked, never into the record: its state is one-time. */
  | { readonly kind: "github-install"; readonly githubAppId: number; readonly returnTo: string }
  /** HQ acts on a waiting installation's repositories. */
  | { readonly kind: "github-accept"; readonly installationId: string }
  /** GitHub suspends the installation. */
  | { readonly kind: "github-suspend"; readonly installationId: string }
  /** GitHub resumes an installation the app suspended. */
  | { readonly kind: "github-resume"; readonly installationId: string };

declare module "../model.ts" {
  interface OperationIntents {
    readonly "task-source": {
      readonly orgId: string;
      /** The application it is written for; `null` for the organization's own. */
      readonly appId: string | null;
      readonly write: TaskSourceWrite;
    };
  }
}

/** The setting a write is read back in. */
export function taskSourceWriteSetting(write: TaskSourceWrite): TaskSourceSetting {
  switch (write.kind) {
    case "slack-connect":
    case "slack-disconnect":
      return "hqSlack";
    case "discord-connect":
    case "discord-disconnect":
      return "hqDiscord";
    case "channel":
    case "channel-stop":
      return write.source === "slack" ? "hqAppSlack" : "hqAppDiscord";
    case "webhook-make":
    case "webhook-delete":
      return "hqAppWebhooks";
    case "schedule-make":
    case "schedule-adopt":
    case "schedule-delete":
      return "hqAppSchedules";
    case "task-limits":
      return "hqTaskLimits";
    case "task-stop":
    case "task-put":
    case "task-plan":
    case "task-need-drop":
    case "task-edit":
    case "task-take":
    case "task-release":
    case "task-done":
    case "task-approve":
    case "task-dismiss":
    case "task-retry":
    case "task-message":
      return "hqAppTasks";
    case "github-manifest":
    case "github-forget":
    case "github-install":
    case "github-accept":
    case "github-suspend":
    case "github-resume":
      return "hqGithub";
  }
}

/** The request id of a press this browser keeps. */
export const pressRequestId = Schema.String.check(
  Schema.isPattern(/^[^\0]{1,256}$/u),
  Schema.makeFilter((id) => id.isWellFormed() && id !== "." && id !== ".."),
);
const mark = Schema.NonEmptyString;
const keptWrite = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("task-take"),
    taskId: mark,
    mateProjectId: mark,
    wordsMark: mark,
  }),
  Schema.Struct({
    kind: Schema.Literals(["task-approve", "task-dismiss"]),
    taskId: mark,
    wordsMark: mark,
  }),
  Schema.Struct({
    kind: Schema.Literals(["task-release", "task-done", "task-retry"]),
    taskId: mark,
    basis: mark,
  }),
]);
/** A numbered press on a task as this browser keeps it: what it acts on and saw, never a crew's words. */
export type KeptTaskWrite = typeof keptWrite.Type;
export const savedTaskPress = Schema.Struct({
  requestId: pressRequestId,
  orgId: mark,
  kind: Schema.Literal("task-source"),
  appId: mark,
  write: keptWrite,
  sentAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type SavedTaskPress = typeof savedTaskPress.Type;

/** The writes HQ answers once under their request id: each says back a mark of the task as read. */
export type TaskPressWrite = Extract<TaskSourceWrite, { readonly kind: KeptTaskWrite["kind"] }>;
export const isTaskPress = (write: TaskSourceWrite): write is TaskPressWrite =>
  write.kind === "task-take" ||
  write.kind === "task-release" ||
  write.kind === "task-done" ||
  write.kind === "task-retry" ||
  write.kind === "task-approve" ||
  write.kind === "task-dismiss";

/** The other writes HQ answers once under their request id: a lost answer is asked for by sending again. */
const REPLAYED: ReadonlySet<TaskSourceWrite["kind"]> = new Set([
  "task-put",
  "task-plan",
  "task-need-drop",
  "task-edit",
  "task-message",
  "webhook-make",
  "schedule-make",
]);
export const isReplayedWrite = (write: TaskSourceWrite): boolean => REPLAYED.has(write.kind);

/** What this browser keeps of a press; `undefined` for one that names no mark, which is never sent. */
export function keptTaskWrite(write: TaskSourceWrite): KeptTaskWrite | undefined {
  if (!isTaskPress(write)) return undefined;
  const { kind, taskId } = write;
  if (kind === "task-take" || kind === "task-approve" || kind === "task-dismiss") {
    const { wordsMark } = write;
    if (!wordsMark) return undefined;
    return kind === "task-take"
      ? { kind, taskId, mateProjectId: write.mateProjectId, wordsMark }
      : { kind, taskId, wordsMark };
  }
  return write.basis ? { kind, taskId, basis: write.basis } : undefined;
}

const taskSource: OperationKind<"task-source"> = {
  kind: "task-source",
  executor: "hq",
  replayByRequestId: ({ write }) => isReplayedWrite(write),
  keptPress: ({ orgId, appId, write }, requestId, sentAt) => {
    const kept = keptTaskWrite(write);
    return kept === undefined || appId === null
      ? undefined
      : { requestId, orgId, kind: "task-source", appId, write: kept, sentAt };
  },
  pressRefusal: (press, answer) =>
    press.kind === "task-source" ? boardRefusal(answer, press.write.kind) : undefined,
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

export const HQ_TASK_SOURCE_KINDS = [taskSource] as const;
