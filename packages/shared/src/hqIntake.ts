/**
 * Where an application's automated Mates take tasks from, and the organization's API keys they run
 * on: HQ's HTTP shapes for both, shared by HQ and the clients.
 *
 * - `PUT /api/apps/:appId/intake` (`HqIntakeRequest` → `HqIntakeView`) points the application's
 *   automated Mates at a GitHub repository's issues carrying a label; `DELETE` stops it. HQ answers
 *   GitHub's webhooks at `webhookUrl`: it makes the hook itself where the repository's token may,
 *   else the person pastes the URL and the secret, shown once, into the repository's settings.
 * - `PUT /api/org/ai-keys/:provider` (`HqAiKeyRequest` → `HqAiKeyView`) keeps the organization's
 *   key for a provider (`OPENCODE_KEY_PROVIDERS`), sealed; `DELETE` forgets it. HQ never shows it.
 * - `POST /api/mate/ai-key` (Mate-authenticated, `HqMateAiKey`) hands the calling Mate the key, for
 *   zcp to put in its project's vault without the conversation ever holding it.
 *
 * @module hqIntake
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  CrewTake,
  MateTaskSource,
  mateBoardProtocolOf,
  TakeNumber,
  TrimmedNonEmptyString,
  ZeropsUserId,
} from "@t3tools/contracts";

import { HqWorkVerdict } from "./hqWorkVerdict.ts";
import { openLiterals } from "./openLiterals.ts";
import { Says } from "./says.ts";
import type { BoardTask } from "./zeropsPermissions.ts";

/** The label HQ takes issues by when none is chosen. */
export const DEFAULT_INTAKE_LABEL = "mate";

export const HqIntakeRequest = Schema.Struct({
  /** `owner/name`, one of the application's repositories with a GitHub remote. */
  repo: TrimmedNonEmptyString,
  label: TrimmedNonEmptyString,
  /** A public repository takes issues only when this says so: anyone can open one. */
  public: Schema.optionalKey(Schema.Boolean),
  /** The repository its page showed it taking issues from, `null` for none. */
  seen: Schema.NullOr(Schema.String),
});
export type HqIntakeRequest = typeof HqIntakeRequest.Type;

export const HqTaskApproval = Schema.Literals(["all", "outside", "none"]);
export type HqTaskApproval = typeof HqTaskApproval.Type;

export const taskSourceFields = {
  approval: Schema.optionalKey(HqTaskApproval),
  stands: Schema.optionalKey(Says),
};

export const HqIntakeView = Schema.Struct({
  ...taskSourceFields,
  appId: Schema.String,
  repo: Schema.String,
  label: Schema.String,
  /** It takes a public repository's issues (`HqIntakeRequest.public`). */
  public: Schema.Boolean,
  webhookUrl: Schema.String,
  hook: Schema.Union([
    /** HQ made the webhook on the repository with its token. */
    Schema.Struct({ kind: Schema.Literal("made") }),
    /**
     * The organization's GitHub app reaches the repository: its own webhook delivers the issues,
     * and the repository has none of HQ's.
     */
    Schema.Struct({ kind: Schema.Literal("app") }),
    /** The person makes it: the secret is shown this once. */
    Schema.Struct({ kind: Schema.Literal("paste"), secret: Schema.String, why: Schema.String }),
  ]),
});
export type HqIntakeView = typeof HqIntakeView.Type;

export const HqAiKeyRequest = Schema.Struct({
  value: TrimmedNonEmptyString,
  /** `setAt` of the key its page showed, `null` for none. */
  seen: Schema.NullOr(Schema.String),
});
export type HqAiKeyRequest = typeof HqAiKeyRequest.Type;

export const HqAiKeyView = Schema.Struct({
  provider: Schema.String,
  set: Schema.Boolean,
  setAt: Schema.NullOr(Schema.String),
  /** The Zerops user id of the Owner or Admin who set it. */
  setBy: Schema.NullOr(Schema.String),
});
export type HqAiKeyView = typeof HqAiKeyView.Type;

export const HqMateAiKey = Schema.Struct({
  provider: Schema.String,
  /** The variable apps read it from (`NEBIUS_API_KEY`). */
  env: Schema.String,
  value: Schema.String,
  /** The provider's OpenAI-compatible base URL. */
  baseUrl: Schema.String,
});
export type HqMateAiKey = typeof HqMateAiKey.Type;

/**
 * Slack (`/api/org/slack`, Owner/Admin): the organization connects a Slack app made from the
 * manifest HQ gives (`GET /api/org/slack/manifest`, its events URL HQ's own), pasting the app's bot
 * token and signing secret, both sealed and never shown back. An application takes tasks from one
 * channel (`PUT /api/apps/:appId/slack`): `@Mate <ask>` there starts a task whose thread is its
 * conversation.
 */
export const HqSlackConnectRequest = Schema.Struct({
  /** Both to connect; once connected, either alone replaces the one HQ holds. */
  botToken: Schema.optionalKey(TrimmedNonEmptyString),
  signingSecret: Schema.optionalKey(TrimmedNonEmptyString),
});
export type HqSlackConnectRequest = typeof HqSlackConnectRequest.Type;

export const HqSlackView = Schema.Struct({
  stands: Schema.optionalKey(Says),
  connected: Schema.Boolean,
  /** The workspace the bot token belongs to, once connected. */
  workspace: Schema.NullOr(Schema.String),
  /** Where Slack sends events: the manifest names it. */
  eventsUrl: Schema.String,
  /**
   * The last time an event's signature did not hold (`401` at `eventsUrl`), and the last time one
   * did; `null` for never. While the refusal is the later, the signing secret is not the app's.
   */
  eventsRefusedAt: Schema.NullOr(Schema.String),
  eventsAcceptedAt: Schema.NullOr(Schema.String),
  /**
   * The Zerops user id of the Owner or Admin who sealed its bot token, and when (ISO); both `null`
   * while not connected.
   */
  connectedBy: Schema.NullOr(Schema.String),
  connectedAt: Schema.NullOr(Schema.String),
});
export type HqSlackView = typeof HqSlackView.Type;

/**
 * The channels the bot is in (`GET /api/org/slack/channels`, a structure writer's), by name, for
 * an application's channel to be picked from; `bot` is its name in the workspace, which people
 * invite to a channel (`null` where HQ does not know it yet).
 */
export const HqSlackChannels = Schema.Struct({
  bot: Schema.NullOr(Schema.String),
  channels: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
});
export type HqSlackChannels = typeof HqSlackChannels.Type;

export const HqChannelRequest = Schema.Struct({ channelId: TrimmedNonEmptyString });
export type HqChannelRequest = typeof HqChannelRequest.Type;

export const HqChannelView = Schema.Struct({
  ...taskSourceFields,
  appId: Schema.String,
  channelId: Schema.String,
  /** The channel's name, without `#`. */
  channel: Schema.String,
});
export type HqChannelView = typeof HqChannelView.Type;

/**
 * A task source's health from its last delivery attempt (`SourceHealth`, mate-hq
 * spec/protocol.md): `since` is the attempt that moved it to its state and cause, `cause` is
 * `null` while `ok`. The cause is open: one this client does not know reads as unknown, and the
 * source is still down since then.
 */
export const HqSourceHealth = Schema.Struct({
  state: Schema.Literals(["ok", "down"]),
  since: Schema.String,
  cause: Schema.NullOr(
    openLiterals([
      "bot-removed",
      "token-revoked",
      "channel-gone",
      "access-lost",
      "unreachable",
      // An issue intake's repository only: archived on GitHub, gone from it or the app's reach, or
      // its code repository's GitHub connection removed.
      "repository-archived",
      "repository-gone",
      "disconnected",
      "connection-stopped",
    ]),
  ),
});
export type HqSourceHealth = typeof HqSourceHealth.Type;

/** An application's Discord channel, set with its approval; absent, the channel keeps its own. */
export const HqDiscordChannelRequest = Schema.Struct({
  channelId: TrimmedNonEmptyString,
  approval: Schema.optionalKey(HqTaskApproval),
});
export type HqDiscordChannelRequest = typeof HqDiscordChannelRequest.Type;

/** An application's Discord channel, and which of its tasks wait for approval. */
export const HqDiscordChannelView = Schema.Struct({
  ...HqChannelView.fields,
  /**
   * The source's health from the bot's last post or edit of a task's message there; null before
   * any attempt and after another channel is set.
   */
  health: Schema.NullOr(HqSourceHealth),
});
export type HqDiscordChannelView = typeof HqDiscordChannelView.Type;

/**
 * Discord (`/api/org/discord`, Owner/Admin): the organization connects a Discord application by its
 * id, public key and bot token (sealed). HQ registers `/mate` and answers Discord's interactions at
 * `interactionsUrl`; `inviteUrl` adds the bot to a server. Only a Discord user who linked their account to a
 * person (`/mate link`) may start or steer a task, unless the channel's approval holds an outsider's task
 * for an Owner or Admin (`mate-hq spec/protocol.md` § Slack, Discord and the GitHub webhook). An
 * application takes tasks from one channel (`PUT /api/apps/:appId/discord`).
 */
export const HqDiscordConnectRequest = Schema.Struct({
  applicationId: TrimmedNonEmptyString,
  publicKey: TrimmedNonEmptyString,
  botToken: TrimmedNonEmptyString,
});
export type HqDiscordConnectRequest = typeof HqDiscordConnectRequest.Type;

export const HqDiscordView = Schema.Struct({
  connected: Schema.Boolean,
  interactionsUrl: Schema.String,
  inviteUrl: Schema.NullOr(Schema.String),
  /**
   * The Zerops user id of the Owner or Admin who sealed its bot token, and when (ISO); both `null`
   * while not connected.
   */
  connectedBy: Schema.NullOr(Schema.String),
  connectedAt: Schema.NullOr(Schema.String),
});
export type HqDiscordView = typeof HqDiscordView.Type;

/**
 * An application's signed webhooks (`/api/apps/:appId/webhooks`): `POST {name}` makes one and
 * answers its URL and secret, the secret this once. A call is `POST <url>` with JSON
 * `{title, body?, url?, author?, dedupeKey?}`, headers `X-Mate-Timestamp: <Unix seconds>` and
 * `X-Mate-Signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>">`; it becomes a task.
 */
export const HqWebhookRequest = Schema.Struct({
  requestId: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
});
export type HqWebhookRequest = typeof HqWebhookRequest.Type;

export const HqWebhookView = Schema.Struct({
  ...taskSourceFields,
  id: Schema.String,
  name: Schema.String,
  url: Schema.String,
  /** Only in the answer that made it. */
  secret: Schema.optionalKey(Schema.String),
  createdAt: Schema.String,
});
export type HqWebhookView = typeof HqWebhookView.Type;

/**
 * An application's schedules (`/api/apps/:appId/schedules`): a brief its automated Mates get as a
 * task each time it is due.
 */
export const HqScheduleRule = Schema.Struct({
  every: Schema.Literals(["day", "weekday", "week"]),
  /** For `week`: 0 Sunday … 6 Saturday. */
  day: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 }))),
  /** `HH:MM`, 24-hour, in `timeZone`. */
  at: Schema.String.check(Schema.isPattern(/^([01]\d|2[0-3]):[0-5]\d$/)),
  /** IANA time zone, e.g. `Europe/Prague`. */
  timeZone: TrimmedNonEmptyString,
});
export type HqScheduleRule = typeof HqScheduleRule.Type;

export const HqScheduleRequest = Schema.Struct({
  card: Schema.NullOr(TrimmedNonEmptyString),
  name: TrimmedNonEmptyString,
  brief: TrimmedNonEmptyString,
  rule: HqScheduleRule,
});
export type HqScheduleRequest = typeof HqScheduleRequest.Type;

export const HqScheduleView = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  brief: Schema.String,
  rule: HqScheduleRule,
  card: Schema.optionalKey(Schema.NullOr(TrimmedNonEmptyString)),
  last: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        due: Schema.String,
        became: Schema.Literals(["ran", "earlier-running", "maker-left", "maker-may-not"]),
        taskId: Schema.NullOr(Schema.String),
      }),
    ),
  ),
  stands: Schema.optionalKey(Says),
  may: Schema.optionalKey(
    Schema.Array(Schema.Struct({ act: Schema.Literal("adopt"), basis: Schema.Literal("1") })),
  ),
  nextAt: Schema.NullOr(Schema.String),
});
export type HqScheduleView = typeof HqScheduleView.Type;

/** The organization's limits on each task (`/api/org/task-limits`, Owner/Admin). */
export const HqTaskLimitsView = Schema.Struct({
  minutes: Schema.Int,
  costUsd: Schema.NullOr(Schema.Number),
  /**
   * What the organization's automated Mates may spend in a calendar month (UTC), all tasks
   * together; `null`: no budget. Reached, HQ hands out no more tasks until the next month or a
   * higher budget.
   */
  monthlyBudgetUsd: Schema.NullOr(Schema.Number),
  /** What they spent this month so far, as their Mates reported it. Read only. */
  spentThisMonthUsd: Schema.Number,
  /**
   * The model the organization's automated Mates run each new task on, as an OpenCode slug (one
   * of `automatedModels`): the default until one is picked.
   */
  model: Schema.String,
});
export type HqTaskLimitsView = typeof HqTaskLimitsView.Type;

/** What HQ includes when it refuses only the amounts on GET /api/org/task-limits. */
export const HqTaskLimitFacts = Schema.Struct({
  minutes: HqTaskLimitsView.fields.minutes,
  model: HqTaskLimitsView.fields.model,
  budgetReached: Schema.Boolean,
});
export type HqTaskLimitsRead = HqTaskLimitsView | typeof HqTaskLimitFacts.Type;

/**
 * A write of the organization's limits on each task (`PUT /api/org/task-limits`): a field left out
 * is kept as HQ holds it. HQ answers {@link HqTaskLimitsView}.
 */
export const HqTaskLimitsRequest = Schema.Struct({
  minutes: Schema.optionalKey(Schema.Int),
  costUsd: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  monthlyBudgetUsd: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  model: Schema.optionalKey(Schema.String),
});
export type HqTaskLimitsRequest = typeof HqTaskLimitsRequest.Type;

/**
 * Who has a task: the automated pool (HQ handed it to `mateProjectId`), or a person who pressed
 * Take for one of their own Mates (`userId`, their Zerops user id).
 */
export const HqTaskTaker = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("pool"), mateProjectId: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("person"),
    userId: Schema.String,
    mateProjectId: Schema.String,
  }),
]);
export type HqTaskTaker = typeof HqTaskTaker.Type;

/**
 * One task another task needs, as the needing task reads it: `waiting` while the needed task is
 * not over; `met` once it ended done with every change linked to it merged; `broken` once it ended
 * any other way (failed, stopped, dropped, or done with a linked change closed unmerged). A task
 * with a need not met is `held`; one broken waits for a person to drop that need or stop the task.
 */
export const HqTaskNeed = Schema.Struct({
  taskId: Schema.String,
  state: Schema.Literals(["waiting", "met", "broken"]),
  /** The needed task's title, also once it ended out of the Board's read. */
  title: Schema.optionalKey(Schema.String),
});
export type HqTaskNeed = typeof HqTaskNeed.Type;

/**
 * One moment of a task's history, as HQ keeps it: `asked`, a question its automated Mate asked, at
 * when it asked it; `answered`, a word its putter said on it from the Board, at when HQ kept it,
 * never its text (every member reads the Board, the word was said to the Mate); `ready`, when a
 * held task's needs were met and it went in line; `edited`, its title or brief changed, at when HQ
 * kept it, `by` the Zerops user id of who changed it; `taken`, a person (`by`) took it onto one of
 * their Mates (`mateProjectId`); `released`, a person (`by`) put it back in line, or HQ did as
 * its Mate left the application (removed, moved to another or detached) or lost its data (no `by`).
 */
export const HqTaskEvent = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("asked"), at: Schema.String, question: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("answered"), at: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("ready"), at: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("edited"), at: Schema.String, by: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("taken"),
    at: Schema.String,
    by: Schema.String,
    mateProjectId: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("released"),
    at: Schema.String,
    by: Schema.optionalKey(Schema.String),
  }),
]);
export type HqTaskEvent = typeof HqTaskEvent.Type;

/** An event of a kind this client does not know reads `undefined`, so a newer HQ's kind is skipped. */
const KnownTaskEvent = Schema.Union([HqTaskEvent, Schema.Undefined]).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(undefined)),
);

/**
 * Where the crew run for a taken task stands, as its Mate tells HQ (`HqTaskProgressRequest`) and the
 * Board reads it (`HqTaskProgress`).
 */
export const HqTaskProgressState = Schema.Literals([
  "working",
  "waiting",
  "paused",
  "finished",
  "stopped",
]);
export type HqTaskProgressState = typeof HqTaskProgressState.Type;

/**
 * A taken task's crew, as its Mate last told HQ (`POST /api/mate/tasks/:taskId/progress`): at work,
 * waiting on its person, paused, finished or stopped, and how many of the run's pieces are done of
 * how many; `at`, when HQ kept the word. It carries no text, name, spend or time.
 */
export const HqTaskProgress = Schema.Struct({
  state: HqTaskProgressState,
  done: Schema.Int,
  total: Schema.Int,
  at: Schema.String,
});
export type HqTaskProgress = typeof HqTaskProgress.Type;

/** A word of a state this client does not know reads as none told, so a newer HQ's state is passed by. */
const KnownTaskProgress = Schema.Union([HqTaskProgress, Schema.Null, Schema.Undefined]).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(null)),
);

/**
 * The Board lane HQ files a task in (mate-hq `spec/protocol.md`, `task.lane`): its Work's stop while
 * its Work has not ended, `making` for a failed task, `stopped` for a stopped or closed one whatever
 * its Work, else `done`.
 */
export const HqTaskLane = Schema.Literals([
  "notStarted",
  "making",
  "checked",
  "merged",
  "live",
  "done",
  "stopped",
]);
export type HqTaskLane = typeof HqTaskLane.Type;

/**
 * What a task a webhook or a schedule made waits for, since when and of whom HQ asks it, by role:
 * whoever may put a task on the application can give it, asked or not. No `askedOf`: of nobody.
 */
export const HqTaskResponse = Schema.Struct({
  kind: Schema.Literals(["answer", "retry"]),
  askedOf: Schema.optionalKey(Schema.String),
  /** The person asked, where that is the schedule's maker. */
  maker: Schema.optionalKey(Schema.String),
  since: Schema.String,
});
export type HqTaskResponse = typeof HqTaskResponse.Type;

/** A response of a kind this client does not know reads as none. */
const KnownTaskResponse = Schema.Union([HqTaskResponse, Schema.Undefined]).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(undefined)),
);

/** One task of an application, as its Board lists it. */
export const HqAppTask = Schema.Struct({
  work: HqWorkVerdict,
  lane: HqTaskLane,
  id: Schema.String,
  /** Where it came from, linked (`MateTaskSource`'s words and address). */
  title: Schema.String,
  label: Schema.String,
  url: Schema.NullOr(Schema.String),
  /**
   * Where it stands: `held` waits for the tasks it needs (`needs`), handed out and taken by nobody;
   * `approval` came from outside the team and waits for an Owner's or Admin's Accept or Dismiss,
   * handed out and taken by nobody (answered only to a read that opts in, `HQ_BOARD_READ`);
   * `stopping` is live with a person's stop taken, until its Mate stops; `review` is done or taken
   * while a change linked to it is open (answered only to a read that opts in, `HQ_BOARD_READ`);
   * `merged` and `closed` are done with its change merged or closed unmerged.
   */
  state: Schema.Literals([
    "held",
    "approval",
    "queued",
    "taken",
    "assigned",
    "working",
    "waiting",
    "stopping",
    "review",
    "done",
    "merged",
    "closed",
    "failed",
    "stopped",
  ]),
  /**
   * Where HQ keeps it, behind what `state` shows: a `review` or `closed` task is stored `done` or
   * `taken`. It decides presses and is never drawn. Absent: an HQ that does not say.
   */
  stored: Schema.optionalKey(Schema.String),
  take: Schema.optionalKey(TakeNumber),
  /** Why a task waits in line or why its Mate has not begun it. */
  stands: Schema.optionalKey(Says),
  /** The automated Mate on it or that had it: its project id and name. */
  mate: Schema.NullOr(Schema.Struct({ projectId: Schema.String, name: Schema.String })),
  /** Its place in the queue while queued (1 = next). */
  position: Schema.optionalKey(Schema.Int),
  /**
   * Who asked, as HQ names them: for a webhook task its caller's `author`; `null` for every other
   * task (Slack, Discord, GitHub intake, schedule), because HQ names no person on the board
   * (`mate-hq spec/protocol.md` § Automation and issue intake).
   */
  requestedBy: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  /**
   * When its work began: an automated Mate's, once it took it; a taken task's, once its Mate said
   * its brief reached the agent (`HqTaskStartedRequest`), `null` while that brief still waits
   * behind the turn under way: next on its Mate. A taken task on a Mate that says no start reads
   * its `takenAt`.
   */
  startedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  spentUsd: Schema.NullOr(Schema.Number),
  workedMs: Schema.NullOr(Schema.Number),
  /**
   * Why it failed or stopped; the question while waiting; done, where its Mate left
   * its work undelivered.
   */
  detail: Schema.NullOr(Schema.String),
  /** Its change in Mate and its pull request on GitHub, once it has them. */
  change: Schema.NullOr(Schema.Struct({ repo: Schema.String, number: Schema.Int })),
  pullRequest: Schema.NullOr(Schema.Struct({ number: Schema.Int, url: Schema.String })),
  /** Where to follow it in Mate (its own conversation, or its Mate's page). */
  link: Schema.NullOr(Schema.String),
  /**
   * The Board's fields, answered only to a read that opts in (`HQ_BOARD_READ`); without it a task
   * names no source, taker or linked change, and no `taken` state.
   * Where it came from (a person's Put on board is `conversation`; their New task on the Board
   * itself, `board`).
   */
  source: Schema.optionalKey(MateTaskSource),
  /**
   * Its brief, the ask's text as its Mate gets it (`MateTask.body`): what a Take sends as its
   * conversation's first message, and what the Board shows every member.
   */
  brief: Schema.optionalKey(Schema.String),
  /**
   * While it is held, queued or waits for approval, HQ's mark of its title and brief as answered
   * here: an Accept (`approveAppTask`) and an edit say it back, so HQ takes either only for the
   * words the person read.
   */
  wordsMark: Schema.optionalKey(Schema.String),
  /** HQ's mark of the hold or attempt an ended write acts on: Release, Mark done and Try again say it back. */
  basis: Schema.optionalKey(Schema.String),
  /** Who has it; `null`: nobody (queued, or ended). */
  taker: Schema.optionalKey(Schema.NullOr(HqTaskTaker)),
  /** When a person took it, while `taken` (ISO). */
  takenAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The changes HQ linked to this task, by number, oldest link first. */
  changes: Schema.optionalKey(Schema.Array(Schema.Int)),
  /**
   * The tasks of the application it needs, each with where that need stands (`HqTaskNeed`);
   * answered, with the `held` state, only to a read that opts in to needs too (`HQ_BOARD_READ`).
   * Absent: it needs none.
   */
  needs: Schema.optionalKey(Schema.Array(HqTaskNeed)),
  /**
   * Its history, oldest first, its newest 20 moments; answered only to a read that opts in to
   * history too (`HQ_BOARD_READ`). An event of a kind this client does not know is `undefined`.
   */
  history: Schema.optionalKey(Schema.Array(KnownTaskEvent)),
  /**
   * What its automated Mate said it did: the closing words of its latest done, which the Mate
   * wrote for everyone where the task came from. `null` while it is not done, and for a task a
   * person took.
   */
  result: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /**
   * What is repaired before a Try again on it can succeed: the key its automated Mate works with,
   * or a limit of Settings › Automation. Absent once it is, and on a task that did not fail.
   */
  repair: Schema.optionalKey(openLiterals(["key", "limit"])),
  /**
   * While a Try again on it waits for its Mate to begin: the Zerops user id of who pressed it, who
   * may take it back (mate-hq `spec/automation.md`). Absent otherwise.
   */
  retriedBy: Schema.optionalKey(Schema.String),
  /** That its Mate refused the latest message a person sent it, in HQ's words. Absent: it did not. */
  messageRefusal: Schema.optionalKey(Schema.String),
  /** That message: who sent it where HQ knows a name, and its words to whom HQ shows them. */
  refusedMessage: Schema.optionalKey(
    Schema.Struct({
      text: Schema.optionalKey(Schema.NullOr(Schema.String)),
      author: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
  /**
   * Its Mate's latest word on the crew run for it (`HqTaskProgress`), kept while a person has it
   * taken and after it ended; `null` for a task nobody took or whose Mate told none.
   */
  progress: Schema.optionalKey(KnownTaskProgress),
  /**
   * The Mate its put named to take it (`HqPutTaskRequest.forMate`), by project id; `null`: any Mate.
   */
  forMate: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** Whether its put made it urgent: in line before every task that is not. */
  urgent: Schema.optionalKey(Schema.Boolean),
  /**
   * While `stopped`: the Zerops user id of the person whose press stopped it (a stop, a dismissal,
   * a hand to another Mate); `null` where no person did (mate-hq `spec/automation.md`, Stopped by).
   */
  stoppedBy: Schema.optionalKey(Schema.NullOr(Schema.String)),
  response: Schema.optionalKey(KnownTaskResponse),
  /** While `stopped`: the task put in its place, where one replaced it; `null`: none. */
  stoppedFor: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ kind: Schema.String, task: Schema.String })),
  ),
});
export type HqAppTask = typeof HqAppTask.Type;

/** Of the open tasks HQ lists to a Mate, what says whether one is still taken, and on which Mate. */
export const HqMateOpenTasks = Schema.Struct({
  tasks: Schema.Array(
    Schema.Struct({
      id: HqAppTask.fields.id,
      state: HqAppTask.fields.state,
      stored: Schema.optionalKey(HqAppTask.fields.state),
      take: HqAppTask.fields.take,
      startedAt: Schema.optionalKey(HqAppTask.fields.startedAt),
      taker: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            mateProjectId: Schema.String,
            kind: Schema.optionalKey(Schema.String),
            userId: Schema.optionalKey(ZeropsUserId),
          }),
        ),
      ),
    }),
  ),
});

/**
 * `GET /api/apps/:appId/tasks`: what is queued, at work, and the latest that ended (mate-hq
 * `spec/protocol.md` S20a).
 */
export const HqAppTasksView = Schema.Struct({
  tasks: Schema.Array(HqAppTask),
});
export type HqAppTasksView = typeof HqAppTasksView.Type;

/**
 * HQ shows a dropped task as stopped. A task awaiting a stop still has a live stored state,
 * so its offers must use `stopping` until the stop finishes.
 */
const storedState = (task: HqAppTask): string => {
  if (task.state === "stopping") return task.state;
  if (task.stored !== undefined) return task.stored;
  // Remove the guess from the taker one release after every HQ sends `stored`.
  const linked = task.state === "review" || task.state === "closed";
  if (linked && task.taker?.kind === "person" && task.takenAt != null) return "taken";
  return task.state === "review" ? "done" : task.state;
};

/** The words by which HQ says that a failed task's Try again waits: for its Mate, or for the month's budget. */
const RETRY_WAITS: ReadonlySet<string> = new Set(["retry-asked", "month-spent"]);

/** Whether the task failed and a Try again of it has not begun. */
export const waitsToRetry = (task: Pick<HqAppTask, "state" | "stands">): boolean =>
  task.state === "failed" && task.stands !== undefined && RETRY_WAITS.has(task.stands.word);

/**
 * A Board task as the task verbs read it (`zeropsPermissions.ts`): where it stands as HQ stores it,
 * its putter, its taker, and who asked to try it again.
 */
export const boardTaskOf = (task: HqAppTask): BoardTask => {
  const stored = storedState(task);
  return {
    stored,
    dropped: task.state === "closed" && stored !== "taken",
    putBy:
      task.source?.kind === "conversation" || task.source?.kind === "board"
        ? task.source.putBy
        : null,
    // A queued task names a Mate only where one it was handed to may still hold it.
    givenBack: task.state === "queued" && task.mate !== null,
    protocol: task.source === undefined ? 1 : mateBoardProtocolOf(task.source),
    taker: task.taker ?? null,
    forMate: task.forMate ?? null,
    retrying: waitsToRetry(task),
    retriedBy: task.retriedBy,
  };
};

/** The words by which HQ says that a take has not begun. */
const NOT_BEGUN: ReadonlySet<string> = new Set(["mate-old", "not-begun", "up-next", "not-heard"]);

/** Whether HQ's answer says that a take has not begun; a word this version does not know does not. */
export const saysNotBegun = (stands: Says | undefined): boolean =>
  stands !== undefined && NOT_BEGUN.has(stands.word);

type TaskBegun = Pick<HqAppTask, "state" | "startedAt" | "stands"> &
  Partial<Pick<HqAppTask, "change" | "changes">>;

/**
 * A task a person took that its Mate has not started: HQ has not heard its brief reach the agent
 * (`startedAt` `null`), so it waits behind the turn under way, next on its Mate. A crew's run tells
 * HQ the start before its first word of progress, so a task a crew works is started too. HQ answers
 * a Mate that says no start as started from its take, and there `stands` says that it has not begun.
 * A change of the task proves its work began. The one answer every surface says Up next by.
 */
export const nextOnItsMate = (task: TaskBegun): boolean =>
  task.state === "taken" &&
  task.change == null &&
  (task.changes ?? []).length === 0 &&
  (task.startedAt === null || saysNotBegun(task.stands));

/** The states before any Mate has a task: every word of HQ's holds there. */
const BEFORE_A_MATE: ReadonlySet<HqAppTask["state"]> = new Set([
  "approval",
  "held",
  "queued",
  "assigned",
]);

/**
 * HQ's words of where a task stands, for a surface to say as they came; `undefined` where it gave
 * none, or where they say not begun of a task that has begun.
 */
export const taskSays = (task: TaskBegun): Says | undefined =>
  saysNotBegun(task.stands) && !BEFORE_A_MATE.has(task.state) && !nextOnItsMate(task)
    ? undefined
    : task.stands;

/** The longest title and brief a person puts on the Board (`HqPutTaskRequest`). */
export const BOARD_TITLE_MAX = 120;
export const BOARD_BRIEF_MAX = 8_000;
/** The longest item id a put names as where in its conversation it was put (`from.itemId`). */
export const TASK_ITEM_MAX = 256;
/** The longest board ask a put names as the one it answers (`from.ask`). */
export const TASK_ASK_MAX = 256;
/** The maximum length of a task message (`HqTaskMessageRequest`). */
export const BOARD_MESSAGE_MAX = 8_000;

/**
 * `POST /api/apps/:appId/tasks` (a signed-in person): a person's **Put on board** — the title and
 * the brief, and where they put it from: one of their conversations, its Mate and conversation in
 * the application (`from`), or the Board itself (no `from`: **New task**, source `board`). HQ
 * answers {@link HqTaskPut}, the task queued at once. Each press goes with its own `pressId`, whose
 * first answer HQ keeps.
 */
export const HqPutTaskRequest = Schema.Struct({
  title: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_TITLE_MAX)),
  brief: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_BRIEF_MAX)),
  from: Schema.optionalKey(
    Schema.Struct({
      mateProjectId: TrimmedNonEmptyString,
      conversationId: TrimmedNonEmptyString,
      /** The conversation's item it is put at, where its trace card stands; HQ keeps up to 256. */
      itemId: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(TASK_ITEM_MAX))),
      /**
       * The conversation's board ask the put answers, by its request id: HQ tells the Mate the
       * task(s) it made for it in the put's own write (`board-put`), so no tab tells it after.
       */
      ask: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(TASK_ASK_MAX))),
    }),
  ),
  /**
   * The put's own request id, the same on every send of one card's or draft's put
   * (`boardPutRequestId`): HQ puts one task per id however often it arrives. The client's operation
   * adds it; a surface never names one.
   */
  requestId: Schema.optionalKey(TrimmedNonEmptyString),
  /**
   * The Mate placed in the application that takes it, by its project id; absent: any Mate. HQ hands
   * it to no other automated Mate and lets no person take it onto another (`task_for_other_mate`);
   * a Mate placed in no or another application is `mate_not_in_app`.
   */
  forMate: Schema.optionalKey(TrimmedNonEmptyString),
  /** In line before every task that is not urgent; absent: by when it came in. */
  urgent: Schema.optionalKey(Schema.Boolean),
  /**
   * The open ask of a Mate that the put answers, whichever application that Mate works in: HQ tells
   * it the task in the put's own write (`board-put`), and the task's source stays as `from` says.
   * One of a Mate the person may not operate is `forbidden/not_mate_operator`.
   */
  answers: Schema.optionalKey(
    Schema.Struct({
      mateProjectId: TrimmedNonEmptyString,
      conversationId: TrimmedNonEmptyString,
      ask: TrimmedNonEmptyString.check(Schema.isMaxLength(TASK_ASK_MAX)),
    }),
  ),
  /**
   * The person's take of the task in the put's own write (`HqTakeTaskRequest`), refused as a take
   * is: nothing is put then.
   */
  take: Schema.optionalKey(
    Schema.Struct({ mateProjectId: TrimmedNonEmptyString, crew: Schema.optionalKey(CrewTake) }),
  ),
});
export type HqPutTaskRequest = typeof HqPutTaskRequest.Type;

/**
 * The request id a Put on board is sent under (`HqPutTaskRequest.requestId`, a plan's
 * `HqPlanTasksRequest.requestId`): one per card — the board ask's request in its chat of its Mate,
 * or a New task's draft on the Board (no `from`) — the same on every send of it, from any tab or
 * device, so HQ answers a repeated put with the task (or a plan's tasks) the first made. A UUID
 * (version 8) of a 128-bit hash of them; HQ scopes it to the application and the person.
 */
export function boardPutRequestId(
  from: { readonly mateProjectId: string; readonly conversationId: string } | undefined,
  card: string,
): string {
  const hex = hash128(
    from === undefined
      ? `board\n${card}`
      : `${from.mateProjectId}\n${from.conversationId}\n${card}`,
  );
  const variant = ((Number.parseInt(hex[16] ?? "0", 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Four 32-bit lanes of a string's hash (cyrb128), as 32 hex digits: the same on every runtime. */
function hash128(text: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1, h2, h3, h4].map((lane) => (lane >>> 0).toString(16).padStart(8, "0")).join("");
}

/** The most tasks one plan puts on the Board (`HqPlanTasksRequest`). */
export const BOARD_PLAN_MAX = 20;

/**
 * One task of a plan: its plan-local `key`, title and brief, and what it needs — other tasks of the
 * plan by their keys, or tasks already on the application's Board by their ids.
 */
export const HqPlanTask = Schema.Struct({
  key: TrimmedNonEmptyString.check(Schema.isMaxLength(64)),
  title: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_TITLE_MAX)),
  brief: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_BRIEF_MAX)),
  needs: Schema.optionalKey(
    Schema.Array(TrimmedNonEmptyString).check(Schema.isMaxLength(BOARD_PLAN_MAX)),
  ),
});
export type HqPlanTask = typeof HqPlanTask.Type;

/**
 * `POST /api/apps/:appId/tasks/plan` (a signed-in person): a plan put on the Board in one write,
 * all or nothing — its tasks, in order, from one of the person's conversations (`from`; absent, put
 * on the Board itself, as a New task is), under the card's
 * request id (`boardPutRequestId`), so a repeat answers the same tasks, and each press with its own
 * `pressId`. HQ answers {@link HqPlanPut}; it refuses a cycle (`invalid/plan_cycle`), a need on
 * no key of the plan nor a task of the application (`invalid/plan_key`), one on another
 * application's task (`forbidden/need_other_app`) and more than {@link BOARD_PLAN_MAX} tasks
 * (`invalid/too_many`).
 */
export const HqPlanTasksRequest = Schema.Struct({
  requestId: TrimmedNonEmptyString,
  from: HqPutTaskRequest.fields.from,
  tasks: Schema.Array(HqPlanTask).check(Schema.isMinLength(1), Schema.isMaxLength(BOARD_PLAN_MAX)),
});
export type HqPlanTasksRequest = typeof HqPlanTasksRequest.Type;

/**
 * The task a put's card stands for. `made: false`: the card made it before, and this press's words
 * changed nothing.
 */
export const HqTaskPut = Schema.Struct({
  did: Schema.Struct({ taskId: Schema.String, made: Schema.Boolean }),
});
export type HqTaskPut = typeof HqTaskPut.Type.did;
/** The tasks a plan's card stands for, in the plan's order; `made` as {@link HqTaskPut} says it. */
export const HqPlanPut = Schema.Struct({
  did: Schema.Struct({ taskIds: Schema.Array(Schema.String), made: Schema.Boolean }),
});
export type HqPlanPut = typeof HqPlanPut.Type.did;

/**
 * `{mateProjectId, crew?}`, a put's `take` and what a numbered Take names beside its request
 * ({@link HqTaskPressRequests}): a queued task taken for one of
 * the person's own Mates in the application; `taken`, its taker that person and Mate. `crew`: a
 * crew of that Mate starts on it, which HQ keeps with the take and hands the Mate in the taken
 * task's frame; a Mate below Board protocol 6 is refused it (`409 mate_cannot_take_crew`).
 */
export const HqTakeTaskRequest = Schema.Struct({
  mateProjectId: TrimmedNonEmptyString,
  crew: Schema.optionalKey(CrewTake),
});
export type HqTakeTaskRequest = typeof HqTakeTaskRequest.Type;

/**
 * A person's numbered press on a task, by its route `POST /api/apps/:appId/tasks/:taskId/<verb>`.
 * HQ keeps the first answer under `requestId` (`POST /api/presses/settle`), and refuses a press
 * whose `basis` or `wordsMark` is no longer the task's (`HqAppTask`).
 */
export interface HqTaskPressRequests {
  readonly take: HqTakeTaskRequest & { readonly requestId: string; readonly wordsMark: string };
  readonly release: { readonly requestId: string; readonly basis: string };
  readonly done: { readonly requestId: string; readonly basis: string };
  readonly retry: { readonly requestId: string; readonly basis: string };
  readonly approve: { readonly requestId: string; readonly wordsMark: string };
  readonly dismiss: { readonly requestId: string; readonly wordsMark: string };
}
/** The task a numbered press acted on, beside the positions that include it (`HqWriteCommit`). */
export const HqTaskPressed = Schema.Struct({ did: Schema.Struct({ taskId: Schema.String }) });

/** One task as it stands (`GET /api/apps/:appId/tasks/:taskId`). */
export const HqTaskAnswer = Schema.Struct({ task: HqAppTask });
export type HqTaskAnswer = typeof HqTaskAnswer.Type;

/** A schedule's or a task's own write under its request id, with what HQ made for it. */
export const HqScheduleMade = Schema.Struct({
  did: Schema.Struct({ scheduleId: Schema.String }),
});

/**
 * `POST /api/apps/:appId/tasks/:taskId/messages` sends the putter's task message to the automated
 * Mate holding it as a `task-message` (`reply`). A `basis` that is no longer the task's
 * (`HqAppTask.basis`) is refused `409 question_moved`.
 */
export const HqTaskMessageRequest = Schema.Struct({
  requestId: TrimmedNonEmptyString,
  basis: Schema.String,
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_MESSAGE_MAX)),
});
export type HqTaskMessageRequest = typeof HqTaskMessageRequest.Type;

/**
 * `PATCH /api/apps/:appId/tasks/:taskId` `{title?, brief?}`, at least one, bounded as a put: a
 * person's put's words changed by its putter or an owner or admin while no Mate works on it
 * (`editTaskPermission`); HQ answers {@link HqTaskPressed}. Another
 * state is refused `409 task_started`, and words other than those `wordsMark` marks `ask_changed`.
 */
export const HqEditTaskRequest = Schema.Struct({
  title: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_TITLE_MAX))),
  brief: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_BRIEF_MAX))),
  /** `HqAppTask.wordsMark` as the person's fields opened. */
  wordsMark: Schema.optionalKey(Schema.String),
});
export type HqEditTaskRequest = typeof HqEditTaskRequest.Type;

export const HqTaskClaimRequest = Schema.Struct({
  conversationId: TrimmedNonEmptyString,
  take: TakeNumber,
});
export type HqTaskClaimRequest = typeof HqTaskClaimRequest.Type;

/**
 * `POST /api/mate/tasks/:taskId/started` `{conversationId, take?}` → `204` (the Mate's project key): the
 * brief of a task its person took on this Mate reached the agent, in that conversation. Until then
 * HQ reads the task taken but not started, next on its Mate (`HqAppTask.startedAt` `null`); a
 * start it holds already is kept. `take` is the brief's take number: HQ refuses another take's.
 */
export const HqTaskStartedRequest = Schema.Struct({
  conversationId: TrimmedNonEmptyString,
  take: Schema.optionalKey(TakeNumber),
});
export type HqTaskStartedRequest = typeof HqTaskStartedRequest.Type;

/**
 * `POST /api/mate/tasks/:taskId/progress` `{seq, state, done, total, take?}` → `204` (the Mate's project
 * key): its Mate's latest word on the crew run for a task its person took on this Mate, `done` of
 * `total` the run's pieces. HQ keeps it only while the task is taken here and only above the `seq`
 * it holds; a `seq` not above answers `204` and changes nothing. `take` is as the start's.
 */
export const HqTaskProgressRequest = Schema.Struct({
  seq: Schema.Int.check(Schema.isGreaterThan(0)),
  state: HqTaskProgressState,
  done: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  total: Schema.Int.check(Schema.isLessThanOrEqualTo(10_000)),
  take: Schema.optionalKey(TakeNumber),
});
export type HqTaskProgressRequest = typeof HqTaskProgressRequest.Type;

/**
 * A device HQ rings for the person when a Mate waits for them (`spec/bell.md` in mate-hq), theirs in
 * every organization:
 *
 * - `GET /api/me/bell` → {@link HqBellView};
 * - `PUT /api/me/bell/devices` {@link HqBellDeviceRequest} → {@link HqBellDeviceKept}: the device
 *   as it is now, seen now, in place of the one it `replaces`; HQ forgets one not seen for 60 days;
 * - `DELETE /api/me/bell/devices?id=…` → `204`;
 * - `GET /api/me/bell/mates` → {@link HqBellMatesView}, the session's organization's;
 * - `PUT /api/me/bell/mates/:projectId` `{rings}` → `204`.
 */
export const HqBellDevice = Schema.Struct({
  id: Schema.String,
  /** `web`: a browser; `iphone`: the iPhone app. */
  kind: Schema.String,
  label: Schema.String,
  addedAt: Schema.String,
  seenAt: Schema.String,
});
export type HqBellDevice = typeof HqBellDevice.Type;

export const HqBellView = Schema.Struct({
  /** The key a browser subscribes with; `null` where this HQ rings no browser. */
  key: Schema.NullOr(Schema.String),
  /** The bundle id of the iPhone app HQ rings; `null`, or absent from an older HQ, where it rings none. */
  iphone: Schema.optionalKey(Schema.NullOr(Schema.String)),
  devices: Schema.Array(HqBellDevice),
});
export type HqBellView = typeof HqBellView.Type;

/** A Mate the person's bell has to do with: their own, or another's they set to ring them. */
export const HqBellMate = Schema.Struct({
  projectId: Schema.String,
  /** `""` while HQ knows none. */
  name: Schema.String,
  face: Schema.String,
  own: Schema.Boolean,
  rings: Schema.Boolean,
});
export type HqBellMate = typeof HqBellMate.Type;

export const HqBellMatesView = Schema.Struct({ mates: Schema.Array(HqBellMate) });

export const HqBellDeviceKept = Schema.Struct({ id: Schema.String });

/** The longest name HQ keeps for a device. */
export const BELL_LABEL_MAX = 100;

const bellDeviceNamed = {
  label: TrimmedNonEmptyString.check(Schema.isMaxLength(BELL_LABEL_MAX)),
  /** The id this device was kept under before its address changed. */
  replaces: Schema.optionalKey(Schema.String),
};

export const HqBellDeviceRequest = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("web"),
    address: TrimmedNonEmptyString,
    keys: Schema.Struct({ p256dh: TrimmedNonEmptyString, auth: TrimmedNonEmptyString }),
    ...bellDeviceNamed,
  }),
  Schema.Struct({
    kind: Schema.Literal("iphone"),
    address: TrimmedNonEmptyString,
    ...bellDeviceNamed,
  }),
]);
export type HqBellDeviceRequest = typeof HqBellDeviceRequest.Type;
