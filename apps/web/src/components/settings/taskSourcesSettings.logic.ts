/**
 * What Settings › Zerops › HQ says of where automated Mates take tasks from besides GitHub — the
 * organization's Slack app and Discord application, an application's channel on each, its
 * webhooks and schedules, the limits on each task — and what its forms take.
 */
import {
  monthSpend,
  type AutomationAction,
  type SettingValue,
  type TaskSourceWrite,
} from "@t3tools/client-runtime/data";
import type { AutomatedModel } from "@t3tools/shared/openCodeKeyProviders";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type {
  HqScheduleRule,
  HqSlackChannels,
  HqSlackView,
  HqTaskApproval,
  HqTaskLimitsView,
} from "@t3tools/shared/hqIntake";

/**
 * What a section shows of its setting: `reading` in its final shape, `withheld` from a viewer HQ
 * refuses, `failed` with HQ's words and *Try again*, or what is `known`.
 */
type SectionState = "reading" | "withheld" | "failed" | "known";

export function sectionState(setting: SettingValue<unknown>): SectionState {
  switch (setting.state) {
    case "unread":
    case "reading":
      return "reading";
    case "withheld":
      return "withheld";
    case "failed":
      return "failed";
    case "known":
      return "known";
  }
}

export function slackLine(view: Pick<HqSlackView, "connected" | "workspace">): string {
  if (!view.connected) return "Not connected";
  return view.workspace === null ? "Connected" : `Connected to ${view.workspace}`;
}

/** What the Slack card says while Slack's events are refused for their signature. */
export const SLACK_SIGNATURE_REFUSED =
  "Slack's messages are refused: the signing secret does not match. Replace it.";

/**
 * Whether Slack's events are refused for their signature now: the last refusal is later than the
 * last event HQ took. ISO instants of one shape compare as text.
 */
export function slackSignatureRefused(
  view: Pick<HqSlackView, "connected" | "eventsRefusedAt" | "eventsAcceptedAt">,
): boolean {
  const refused = view.eventsRefusedAt;
  if (!view.connected || refused === null) return false;
  const accepted = view.eventsAcceptedAt;
  return accepted === null || refused > accepted;
}

const inviteWords = (bot: string | null) => `Invite @${bot ?? "Mate"} to a channel first.`;

/** What an application's Slack channel is picked from: the bot's channels, or where to start. */
export function slackChannelChoices(
  held: HqSlackChannels,
):
  | { readonly kind: "channels"; readonly channels: HqSlackChannels["channels"] }
  | { readonly kind: "none"; readonly words: string } {
  return held.channels.length === 0
    ? { kind: "none", words: inviteWords(held.bot) }
    : { kind: "channels", channels: held.channels };
}

/** Where the bot is, in Settings: its channels, or that it is in none yet. */
export function slackChannelsLine(held: HqSlackChannels): string {
  const names = held.channels.map((channel) => `#${channel.name}`);
  if (names.length === 0) return inviteWords(held.bot);
  if (names.length === 1) return `In ${names[0]}.`;
  return `In ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.`;
}

/** Whether a connected Slack's Replace is pressable: a key typed, and every one typed holds. */
export function replaceKeysReady(botToken: string, signingSecret: string): boolean {
  const typed = (
    [
      ["slack-bot-token", botToken],
      ["slack-signing-secret", signingSecret],
    ] as const
  ).filter(([, value]) => value.trim() !== "");
  return typed.length > 0 && connectKeysReady(typed);
}

/** The channel an application takes tasks from, by its name. */
export function channelLine(view: { readonly channel: string }): string {
  return `Takes tasks from #${view.channel}`;
}

/**
 * A Discord channel's approval choices, in the order its select offers them: which of its tasks
 * wait for an owner's or admin's Accept before a Mate takes one (`HqTaskApproval`).
 */
export const APPROVAL_CHOICES: ReadonlyArray<{
  readonly value: HqTaskApproval;
  readonly label: string;
}> = [
  { value: "none", label: "Only the team can ask" },
  { value: "outside", label: "Hold tasks from outside the team for approval" },
  { value: "all", label: "Hold every task for approval" },
];

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Every Monday at 09:00, Europe/Prague". */
export function scheduleLine(rule: HqScheduleRule): string {
  const when =
    rule.every === "day"
      ? "Every day"
      : rule.every === "weekday"
        ? "Every weekday"
        : `Every ${DAYS[rule.day ?? 1]}`;
  return `${when} at ${rule.at}, ${rule.timeZone}`;
}

/** When a schedule runs next, in the viewer's words for a moment (`moment`); or that it rests. */
export function scheduleNextLine(nextAt: string | null, moment: (iso: string) => string): string {
  return nextAt === null ? "Paused" : `Next ${moment(nextAt)}`;
}

const dollars = (amount: number) =>
  Number.isInteger(amount) ? `$${String(amount)}` : `$${amount.toFixed(2)}`;

export function limitsLine(limits: Pick<HqTaskLimitsView, "minutes" | "costUsd">): string {
  const minutes = `${String(limits.minutes)} ${limits.minutes === 1 ? "minute" : "minutes"} of work`;
  return limits.costUsd === null
    ? `A task stops after ${minutes}.`
    : `A task stops after ${minutes} or ${dollars(limits.costUsd)} of model use.`;
}

/** What a write under way says on its press's line. */
export function workingWords(verb: TaskSourceWrite["kind"]): string {
  switch (verb) {
    case "slack-connect":
    case "discord-connect":
      return "Connecting…";
    case "slack-disconnect":
    case "discord-disconnect":
      return "Disconnecting…";
    case "github-forget":
      return "Removing…";
    case "github-manifest":
    case "github-install":
      return "Opening GitHub…";
    case "github-accept":
      return "Accepting…";
    case "github-suspend":
      return "Suspending…";
    case "github-resume":
      return "Resuming…";
    case "webhook-make":
    case "schedule-make":
      return "Making…";
    case "webhook-delete":
    case "schedule-delete":
      return "Deleting…";
    case "channel-stop":
    case "task-stop":
      return "Stopping…";
    case "channel":
    case "task-limits":
      return "Saving…";
    case "task-put":
    case "task-plan":
      return "Putting it on the Board…";
    case "task-need-drop":
      return "Dropping the need…";
    case "task-edit":
      return "Saving…";
    case "task-take":
      return "Taking…";
    case "task-release":
      return "Releasing…";
    case "task-done":
      return "Marking done…";
    case "task-approve":
      return "Accepting…";
    case "task-dismiss":
      return "Dismissing…";
    case "task-retry":
      return "Asking its Mate to try again…";
    case "task-message":
      return "Sending…";
  }
}

/** What the organization's automated Mates spent this month, against its budget (`monthSpend`). */
export function budgetLine(limits: HqTaskLimitsView): string {
  const { spent, budget, reached } = monthSpend(limits);
  if (budget === null) return `No monthly budget. ${spent} spent this month.`;
  return reached
    ? `${spent} of ${budget} spent this month: no task starts until next month or a higher budget.`
    : `${spent} of ${budget} spent this month.`;
}

/** A model's price as Settings says it: "$0.15 in · $0.50 out per million tokens". */
export function modelPriceWords(offer: AutomatedModel): string {
  const { input, output } = offer.usdPerMillion;
  return `$${input.toFixed(2)} in · $${output.toFixed(2)} out per million tokens`;
}

/** A write's refusal, or its lost answer, in HQ's words; nothing otherwise. */
export function taskSourceProblem(action: AutomationAction<string>): string | null {
  return action.kind === "failed" || action.kind === "unresolved" ? action.words : null;
}

const MINUTES_MAX = 1440;
const COST_MAX = 10_000;
const BUDGET_MAX = 1_000_000;
const MINUTES_WORDS = "Minutes are a whole number from 1 to 1,440.";
const COST_WORDS = "Cost is an amount above $0 and at most $10,000, or empty for none.";
const BUDGET_WORDS = hqRefusalWords({ code: "invalid", reason: "budget" });

export type TaskLimitField = "minutes" | "costUsd" | "monthlyBudgetUsd";

/** A field commit changes one limit. HQ still requires both per-task values on each write. */
export function taskLimitWrite(
  held: Pick<HqTaskLimitsView, TaskLimitField>,
  field: TaskLimitField,
  typed: string,
): Extract<TaskSourceWrite, { kind: "task-limits" }> | { readonly error: string } | null {
  const text = typed.trim();
  const amount = text === "" ? null : Number(text);
  if (field === "minutes") {
    if (amount === null || !/^\d+$/u.test(text) || amount < 1 || amount > MINUTES_MAX)
      return { error: MINUTES_WORDS };
  } else {
    const max = field === "costUsd" ? COST_MAX : BUDGET_MAX;
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0 || amount > max))
      return { error: field === "costUsd" ? COST_WORDS : BUDGET_WORDS };
  }
  if (held[field] === amount) return null;
  return {
    kind: "task-limits",
    limits: {
      minutes: held.minutes,
      costUsd: held.costUsd,
      [field]: amount,
    },
  };
}

/** Slack's page that makes an app, from a manifest when one is given. */
export const SLACK_NEW_APP = "https://api.slack.com/apps?new_app=1";

/**
 * What HQ's manifest makes in one press: Slack's new-app page with the manifest whole, and what
 * the person sees of it before pressing — the addresses Slack sends its requests to (HQ's own) and
 * the scopes the bot asks for. `null` where the text is no manifest.
 */
export function slackManifestApp(text: string): {
  readonly createUrl: string;
  readonly requestUrls: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
} | null {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) return null;
  const read = manifest as {
    readonly oauth_config?: { readonly scopes?: { readonly bot?: unknown } };
    readonly settings?: {
      readonly event_subscriptions?: { readonly request_url?: unknown };
      readonly interactivity?: { readonly request_url?: unknown };
    };
  };
  const strings = (values: ReadonlyArray<unknown>) =>
    values.filter((value): value is string => typeof value === "string" && value !== "");
  const bot = read.oauth_config?.scopes?.bot;
  return {
    createUrl: `${SLACK_NEW_APP}&manifest_json=${encodeURIComponent(JSON.stringify(manifest))}`,
    requestUrls: strings([
      read.settings?.event_subscriptions?.request_url,
      read.settings?.interactivity?.request_url,
    ]),
    scopes: Array.isArray(bot) ? strings(bot) : [],
  };
}

/**
 * A key a connection's form takes, checked as HQ checks it (`mate-hq spec/protocol.md` § Slack, Discord
 * and the GitHub webhook).
 */
type ConnectKey =
  | "slack-bot-token"
  | "slack-signing-secret"
  | "discord-application-id"
  | "discord-public-key"
  | "discord-bot-token";

const CONNECT_KEYS: Record<ConnectKey, { readonly holds: RegExp; readonly words: string }> = {
  "slack-bot-token": { holds: /^xoxb-[\x21-\x7e]+$/u, words: "A bot token starts with xoxb-." },
  "slack-signing-secret": { holds: /^[\x21-\x7e]+$/u, words: "A signing secret has no spaces." },
  "discord-application-id": {
    holds: /^\d{1,20}$/u,
    words: "An application ID is a number of up to 20 digits.",
  },
  "discord-public-key": {
    holds: /^[0-9a-f]{64}$/iu,
    words: "A public key is 64 characters, 0–9 and a–f.",
  },
  "discord-bot-token": { holds: /^[\x21-\x7e]+$/u, words: "A bot token has no spaces." },
};

/** What is wrong with a key as typed; nothing while it is empty or holds. */
export function connectKeyProblem(key: ConnectKey, typed: string): string | null {
  const text = typed.trim();
  if (text === "") return null;
  return CONNECT_KEYS[key].holds.test(text) ? null : CONNECT_KEYS[key].words;
}

/** Whether every key is typed and holds: Connect is pressable. */
export function connectKeysReady(keys: ReadonlyArray<readonly [ConnectKey, string]>): boolean {
  return keys.every(
    ([key, typed]) => typed.trim() !== "" && connectKeyProblem(key, typed) === null,
  );
}
