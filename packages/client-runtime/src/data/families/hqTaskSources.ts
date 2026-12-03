/**
 * Where automated Mates take tasks from besides GitHub, as the settings read it: the
 * organization's Slack app and Discord application (connected or not, never a token), the
 * manifest a Slack app is made from, the channels its bot is in, the limits on each task; and, per application, the channel
 * it takes tasks from on each, its signed webhooks (never a secret), its schedules, and the tasks
 * its automated Mates took (its Automation board). Each is read
 * while a screen demands it. A webhook's secret, which HQ shows only as it is made, is held only
 * while the screen that made it stays open (`hqWebhookReveal`). The organization's GitHub app
 * (connected or not, never its key) is read the same way, beside them in Settings › Automation.
 */
import type {
  HqAppTask,
  HqChannelView,
  HqSnooze,
  HqDiscordView,
  HqScheduleView,
  HqSlackChannels,
  HqSlackView,
  HqTaskLimitsView,
  HqWebhookView,
} from "@t3tools/shared/hqIntake";
import type { HqGithubView } from "@t3tools/shared/hqGithub";
import type { ReleasePosition } from "@t3tools/shared/hqRelease";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqSlack: HqSlackView;
    /** The manifest's JSON, as the person copies it into Slack. */
    readonly hqSlackManifest: string;
    /** The channels the bot is in: what an application's Slack channel is picked from. */
    readonly hqSlackChannels: HqSlackChannels;
    readonly hqDiscord: HqDiscordView;
    readonly hqTaskLimits: HqTaskLimitsView;
    /**
     * What the person set aside until it changes (`HqSnooze`), theirs on every device: read while
     * a surface that hides them is shown.
     */
    readonly hqSnoozes: ReadonlyArray<HqSnooze>;
    /** The organization's GitHub app: where it is installed, never its key. */
    readonly hqGithub: HqGithubView;
    readonly hqAppSlack: { readonly channel: HqChannelView | null };
    readonly hqAppDiscord: { readonly channel: HqChannelView | null };
    /** Never with a secret: HQ shows one only as the webhook is made. */
    readonly hqAppWebhooks: ReadonlyArray<HqWebhookView>;
    readonly hqAppSchedules: ReadonlyArray<HqScheduleView>;
    /**
     * Its tasks: queued, at work, and the latest that ended. Read again while shown as HQ's
     * navigation says its automated Mates' tasks moved (`hqTaskBoardRefresh`): HQ streams no
     * board of its own.
     */
    readonly hqAppTasks: ReadonlyArray<HqAppTask>;
    /**
     * The records of its tasks a conversation's chapters name that its tasks' read does not hold
     * (they ended before its latest), as HQ answered for the ids asked (`asked`,
     * `namedTasksAsk`): read beside its tasks while a chapter is shown, and again as they move.
     */
    readonly hqAppNamedTasks: {
      readonly asked: ReadonlyArray<string>;
      readonly tasks: ReadonlyArray<HqAppTask>;
    };
    /**
     * Where its merged changes stand in its productions (`ReleasePosition`), as HQ
     * answered for the changes asked (`asked`, each `repo:number`): read beside its Board, and
     * again as they merge or a production's newest release moves (`releasePositionsSignature`).
     */
    readonly hqAppReleasePositions: {
      readonly asked: ReadonlyArray<string>;
      readonly positions: ReadonlyArray<ReleasePosition>;
    };
    /**
     * The latest write of this account's to one of them (to one task — a take, release, done,
     * stop or a need dropped: `taskWriteRequestId`; an answer: `taskAnswerRequestId`; a put or
     * a plan, by the card it came from: `taskPutRequestId`),
     * by its request. For writes that await a read, `after` is the last read started before
     * HQ answered. A Take settles from its receipt or task state.
     */
    readonly hqTaskSourceRequest: { readonly requestId: string; readonly after: number | null };
    /** The webhook made from this screen, with its secret, while the screen stays open. */
    readonly hqWebhookReveal: { readonly requestId: string; readonly view: HqWebhookView | null };
  }
}

export interface OrgSettingKey {
  readonly orgId: string;
}
export interface AppSettingKey {
  readonly orgId: string;
  readonly appId: string;
}

/** What is read per organization, and per application. */
export const ORG_SETTINGS = [
  "hqSlack",
  "hqSlackManifest",
  "hqSlackChannels",
  "hqDiscord",
  "hqTaskLimits",
  "hqGithub",
  "hqSnoozes",
] as const;
export const APP_SETTINGS = [
  "hqAppSlack",
  "hqAppDiscord",
  "hqAppWebhooks",
  "hqAppSchedules",
  "hqAppTasks",
  "hqAppNamedTasks",
  "hqAppReleasePositions",
] as const;
export type OrgSetting = (typeof ORG_SETTINGS)[number];
export type AppSetting = (typeof APP_SETTINGS)[number];
export type TaskSourceSetting = OrgSetting | AppSetting;
export type SettingKeyOf<F extends TaskSourceSetting> = F extends OrgSetting
  ? OrgSettingKey
  : AppSettingKey;

const SUFFIX: Readonly<Record<TaskSourceSetting, string>> = {
  hqSlack: "slack",
  hqSlackManifest: "slack-manifest",
  hqSlackChannels: "slack-channels",
  hqDiscord: "discord",
  hqTaskLimits: "task-limits",
  hqGithub: "github",
  hqSnoozes: "snoozes",
  hqAppSlack: "app-slack",
  hqAppDiscord: "app-discord",
  hqAppWebhooks: "app-webhooks",
  hqAppSchedules: "app-schedules",
  hqAppTasks: "app-tasks",
  hqAppNamedTasks: "app-named-tasks",
  hqAppReleasePositions: "app-release-positions",
};

export const settingId = (key: OrgSettingKey | AppSettingKey): string =>
  "appId" in key ? JSON.stringify([key.orgId, key.appId]) : JSON.stringify([key.orgId]);
export const settingScope = (family: TaskSourceSetting, key: OrgSettingKey | AppSettingKey) =>
  `hq:${key.orgId}:${SUFFIX[family]}:${settingId(key)}` satisfies ScopeKey;
/** The link a setting is read on: its fault is the read's own. */
export const settingLink = (family: TaskSourceSetting, key: OrgSettingKey | AppSettingKey) =>
  `hq:${SUFFIX[family]}-${encodeURIComponent(settingId(key))}` satisfies LinkKey;

/** The request record's id: which setting it was written to. */
export const settingRequestId = (
  family: TaskSourceSetting,
  key: OrgSettingKey | AppSettingKey,
): string => JSON.stringify([family, settingId(key)]);
export const settingRequestScope = (
  family: TaskSourceSetting,
  key: OrgSettingKey | AppSettingKey,
): ScopeKey => `hq:${key.orgId}:task-source-request:${settingRequestId(family, key)}`;
/**
 * A write to one of an application's tasks (a take, release, done or stop) has a request
 * record of its own, by the task: every surface showing the task reads the same one, and a write to
 * another task never hides where this one stands.
 */
export const taskWriteRequestId = (key: AppSettingKey, taskId: string): string =>
  JSON.stringify(["hqAppTasks", settingId(key), "task", taskId]);
export const taskWriteRequestScope = (key: AppSettingKey, taskId: string): ScopeKey =>
  `hq:${key.orgId}:task-source-request:${taskWriteRequestId(key, taskId)}`;
/** The answer's receipt survives other actions on the task. */
export const taskAnswerRequestId = (key: AppSettingKey, taskId: string): string =>
  JSON.stringify(["hqAppTasks", settingId(key), "answer", taskId]);
export const taskAnswerRequestScope = (key: AppSettingKey, taskId: string): ScopeKey =>
  `hq:${key.orgId}:task-source-request:${taskAnswerRequestId(key, taskId)}`;
/**
 * A Put on board, a single task's or a plan's, has a request record by the card it was pressed on
 * (`card`: the board ask's request id, or the composer's own): the card reads where its put
 * stands.
 */
export const taskPutRequestId = (key: AppSettingKey, card: string): string =>
  JSON.stringify(["hqAppTasks", settingId(key), "put", card]);
export const taskPutRequestScope = (key: AppSettingKey, card: string): ScopeKey =>
  `hq:${key.orgId}:task-source-request:${taskPutRequestId(key, card)}`;
export const webhookRevealScope = (key: AppSettingKey): ScopeKey =>
  `hq:${key.orgId}:webhook-reveal:${settingId(key)}`;

const detail = <F extends TaskSourceSetting | "hqTaskSourceRequest" | "hqWebhookReveal">(
  family: F,
  suffix: string,
): FamilySpec<F> => ({
  family,
  authority: "hq",
  scope: { source: "hq", suffix, leaving: "removed", demand: "detail", mode: "once" },
});

export const hqSlackFamily = detail("hqSlack", SUFFIX.hqSlack);
export const hqSlackManifestFamily = detail("hqSlackManifest", SUFFIX.hqSlackManifest);
export const hqSlackChannelsFamily = detail("hqSlackChannels", SUFFIX.hqSlackChannels);
export const hqDiscordFamily = detail("hqDiscord", SUFFIX.hqDiscord);
export const hqTaskLimitsFamily = detail("hqTaskLimits", SUFFIX.hqTaskLimits);
export const hqGithubFamily = detail("hqGithub", SUFFIX.hqGithub);
export const hqSnoozesFamily = detail("hqSnoozes", SUFFIX.hqSnoozes);
export const hqAppSlackFamily = detail("hqAppSlack", SUFFIX.hqAppSlack);
export const hqAppDiscordFamily = detail("hqAppDiscord", SUFFIX.hqAppDiscord);
export const hqAppWebhooksFamily = detail("hqAppWebhooks", SUFFIX.hqAppWebhooks);
export const hqAppSchedulesFamily = detail("hqAppSchedules", SUFFIX.hqAppSchedules);
export const hqAppTasksFamily = detail("hqAppTasks", SUFFIX.hqAppTasks);
export const hqAppNamedTasksFamily = detail("hqAppNamedTasks", SUFFIX.hqAppNamedTasks);
export const hqAppReleasePositionsFamily = detail(
  "hqAppReleasePositions",
  SUFFIX.hqAppReleasePositions,
);
export const hqTaskSourceRequestFamily = detail("hqTaskSourceRequest", "task-source-request");
export const hqWebhookRevealFamily = detail("hqWebhookReveal", "webhook-reveal");
