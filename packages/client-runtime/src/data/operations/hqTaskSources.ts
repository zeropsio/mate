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
   * the composer's): HQ's answer, the task queued, goes back to the card (`putTask`). A New task's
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
  | { readonly kind: "task-need-drop"; readonly taskId: string; readonly neededId: string }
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
    }
  /** A taken task given back to the queue. */
  | { readonly kind: "task-release"; readonly taskId: string }
  /** A taken task marked done by its taker. */
  | { readonly kind: "task-done"; readonly taskId: string }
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
  | { readonly kind: "task-dismiss"; readonly taskId: string }
  /** A failed standalone task's Mate asked by its putter to try it again (HQ's `retry` ask). */
  | { readonly kind: "task-retry"; readonly taskId: string }
  /** The reader's answer to an open task question HQ addresses to them (an `answer` in `asks`). */
  | {
      readonly kind: "task-message";
      readonly taskId: string;
      readonly askedAt: string;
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
  | { readonly kind: "github-accept"; readonly installationId: number | string }
  /** GitHub suspends the installation. */
  | { readonly kind: "github-suspend"; readonly installationId: number }
  /** GitHub resumes an installation the app suspended. */
  | { readonly kind: "github-resume"; readonly installationId: number | string };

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

const taskSource: OperationKind<"task-source"> = {
  kind: "task-source",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

export const HQ_TASK_SOURCE_KINDS = [taskSource] as const;
