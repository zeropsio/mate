/**
 * A task from outside for an automated Mate: work that came from where a team keeps its work (a
 * GitHub issue first), not from a person typing to the Mate. HQ takes it in, queues it for the
 * application's automated Mates and hands each to one that is free; the Mate works it in a
 * conversation of its own and says how it went.
 *
 * @module mateTask
 */
import * as Schema from "effect/Schema";

import { PositiveInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const MATE_TASK_TITLE_MAX = 256;
/** How much of the issue's text a task carries; the rest stays on GitHub, a link away. */
export const MATE_TASK_BODY_MAX = 16_000;

const SourceTitle = TrimmedNonEmptyString.check(Schema.isMaxLength(MATE_TASK_TITLE_MAX));

/** A GitHub issue labelled for the application's automated Mates. */
export const GithubIssueSource = Schema.Struct({
  kind: Schema.Literal("github-issue"),
  /** `owner/name`. */
  repo: TrimmedNonEmptyString,
  number: PositiveInt,
  url: TrimmedNonEmptyString,
  title: SourceTitle,
  /** The GitHub login that opened the issue, or none known. */
  author: Schema.NullOr(TrimmedNonEmptyString),
});
export type GithubIssueSource = typeof GithubIssueSource.Type;

/** A Slack message that mentioned Mate in a channel mapped to the application: its thread. */
export const SlackThreadSource = Schema.Struct({
  kind: Schema.Literal("slack-thread"),
  /** The workspace's name, as people know it. */
  workspace: TrimmedNonEmptyString,
  /** The channel's name, without `#`. */
  channel: TrimmedNonEmptyString,
  /** The thread's permalink. */
  url: TrimmedNonEmptyString,
  /** The ask's first line. */
  title: SourceTitle,
  /** The person's display name, or none known. */
  author: Schema.NullOr(TrimmedNonEmptyString),
});
export type SlackThreadSource = typeof SlackThreadSource.Type;

/** A Discord `/mate` command in a channel mapped to the application: the thread the bot opened. */
export const DiscordThreadSource = Schema.Struct({
  kind: Schema.Literal("discord-thread"),
  /** The server's (guild's) name. */
  server: TrimmedNonEmptyString,
  /** The channel's name, without `#`. */
  channel: TrimmedNonEmptyString,
  /** The thread's link. */
  url: TrimmedNonEmptyString,
  title: SourceTitle,
  /** The name Discord shows for its asker, so an approver knows who asked; none known. */
  author: Schema.NullOr(TrimmedNonEmptyString),
});
export type DiscordThreadSource = typeof DiscordThreadSource.Type;

/** A call on one of the application's signed webhooks (Sentry, PagerDuty, a Jira rule…). */
export const WebhookSource = Schema.Struct({
  kind: Schema.Literal("webhook"),
  /** The webhook's name, as the application's settings name it. */
  name: TrimmedNonEmptyString,
  /** A link the caller gave to what it is about, or none. */
  url: Schema.NullOr(TrimmedNonEmptyString),
  title: SourceTitle,
  author: Schema.NullOr(TrimmedNonEmptyString),
});
export type WebhookSource = typeof WebhookSource.Type;

/** A schedule of the application's ("every Monday at 9:00 …"): one task each time it is due. */
export const ScheduleSource = Schema.Struct({
  kind: Schema.Literal("schedule"),
  /** The schedule's name. */
  name: TrimmedNonEmptyString,
  title: SourceTitle,
});
export type ScheduleSource = typeof ScheduleSource.Type;

/**
 * A person's **Put on board** in one of their conversations: who put it (their Zerops user id), the
 * Mate and conversation it came from, and the title they saw; the brief they saw is the task's
 * body. The way back to that conversation opens only for people with access to that Mate.
 */
export const ConversationSource = Schema.Struct({
  kind: Schema.Literal("conversation"),
  putBy: TrimmedNonEmptyString,
  mateProjectId: TrimmedNonEmptyString,
  conversationId: TrimmedNonEmptyString,
  /**
   * The conversation's item it was put at: its trace card stands after it. Null or absent where the
   * put named none (an older Mate): the card stands at the conversation's end.
   */
  itemId: Schema.optionalKey(Schema.NullOr(TrimmedNonEmptyString)),
  title: SourceTitle,
});
export type ConversationSource = typeof ConversationSource.Type;

/**
 * A person's **New task** on an application's Board: who put it (their Zerops user id) and the
 * title they wrote; the brief they wrote is the task's body. No Mate and no conversation stand
 * behind it, so it has no way back.
 */
export const BoardSource = Schema.Struct({
  kind: Schema.Literal("board"),
  putBy: TrimmedNonEmptyString,
  title: SourceTitle,
});
export type BoardSource = typeof BoardSource.Type;

/**
 * A task a person's connected assistant (ChatGPT, Claude…) added: the name the assistant gives
 * itself and the title it wrote; its brief is the task's body. It is handed out only once an Owner
 * or Admin approved it, and has no way back.
 */
export const AssistantSource = Schema.Struct({
  kind: Schema.Literal("assistant"),
  name: TrimmedNonEmptyString,
  title: SourceTitle,
});
export type AssistantSource = typeof AssistantSource.Type;

/** Where a task came from, as its card draws it. */
export const MateTaskSource = Schema.Union([
  GithubIssueSource,
  SlackThreadSource,
  DiscordThreadSource,
  WebhookSource,
  ScheduleSource,
  ConversationSource,
  BoardSource,
  AssistantSource,
]);
export type MateTaskSource = typeof MateTaskSource.Type;

/**
 * The Board protocol a Mate advertises in its overview (`identity.board`): 1, it takes a task put
 * on the Board from a conversation (`ConversationSource`); 2, also one a person put on the Board
 * directly (`BoardSource`); 3, it also tells HQ a taken task's start, when its brief reaches the
 * agent (`HqTaskStartedRequest`); 4, it also shows its agent the pictures a brief names;
 * 5, it receives the briefs of tasks a person takes on it directly from HQ and acknowledges
 * their stops; 6, it starts the crew a person's Take names on the task itself
 * (`HqTakeTaskRequest.crew`, handed back in the taken task's frame); 7, it takes a task a connected
 * assistant added (`AssistantSource`).
 */
export const MATE_BOARD_PROTOCOL = 7;

/**
 * The least Board protocol a Mate reads a task's source at (`MATE_BOARD_PROTOCOL`): 2 for one put
 * on the Board directly, 7 for a connected assistant's, 1 for every other. A Mate below it cannot take the task, by HQ's hand-out
 * or a person's Take.
 */
export function mateBoardProtocolOf(source: MateTaskSource): number {
  return source.kind === "assistant" ? 7 : source.kind === "board" ? 2 : 1;
}

/**
 * A task of the Board a person took for one of their own Mates, as its brief carries it: HQ's id of
 * the task and where it came from. The brief is sent as the person into the conversation it is
 * taken into, whose task in hand it is from then on (`ConversationRow.takenTasks`).
 */
export const TakenTask = Schema.Struct({ taskId: TrimmedNonEmptyString, source: MateTaskSource });
export type TakenTask = typeof TakenTask.Type;

/** What a task may spend before its Mate stops it and says where it got to. */
export const MateTaskLimits = Schema.Struct({
  /** Minutes of the agent at work on it. */
  minutes: PositiveInt,
  /** US dollars of model use, as the provider reports it; none: no cost limit. */
  costUsd: Schema.NullOr(Schema.Number.check(Schema.isGreaterThan(0))),
});
export type MateTaskLimits = typeof MateTaskLimits.Type;

/**
 * The most one task's report may say it spent or worked: past any limit a person can set, so a
 * broken or hostile report cannot fill the organization's month or fail HQ's write.
 */
export const TASK_SPENT_MAX = 100_000;
export const TASK_WORKED_MAX = 100 * 24 * 60 * 60_000;

/**
 * Who a task's commits are by: the organization's GitHub app's bot (`<slug>[bot]`, its address
 * `<bot user id>+<slug>[bot]@users.noreply.github.com`), so GitHub shows them as the bot's.
 */
export const MateTaskCommitAuthor = Schema.Struct({
  name: TrimmedNonEmptyString,
  email: TrimmedNonEmptyString,
});
export type MateTaskCommitAuthor = typeof MateTaskCommitAuthor.Type;

/** The brief HQ sends for a Board task. */
export const MateTaskBrief = Schema.Struct({
  /** HQ's id of the task: the same task handed twice is one task. */
  id: TrimmedNonEmptyString,
  source: MateTaskSource,
  /** The ask's text (the issue's, the message's, the call's, the schedule's), cut to `MATE_TASK_BODY_MAX`. */
  body: Schema.String.check(Schema.isMaxLength(MATE_TASK_BODY_MAX)),
});
export type MateTaskBrief = typeof MateTaskBrief.Type;

/** HQ's number of one take of a task: the Mate returns it as it came in each start and progress of that take. */
export const TakeNumber = Schema.Int.check(Schema.isGreaterThan(0));

/** A taken task's brief with its take number, absent where HQ sent none. */
export interface TakenTaskBrief extends MateTaskBrief {
  readonly take?: number;
}

/** An automated assignment as HQ hands it to a Mate. */
export const MateTask = Schema.Struct({
  ...MateTaskBrief.fields,
  /** What it may spend. */
  limits: MateTaskLimits,
  /**
   * Who its commits are by, where its application mirrors to GitHub through the organization's
   * app and HQ knows the app's bot; absent otherwise (a token's mirror, none, GitHub out of reach):
   * the Mate leaves its working copies' author as it is.
   */
  commitAuthor: Schema.optionalKey(MateTaskCommitAuthor),
});
export type MateTask = typeof MateTask.Type;

/**
 * How a task stands, as its Mate says: taken (`accepted`), worked on (`working`), waiting for a
 * person's answer (`waiting`, with its `question`), finished (`done`), not finished (`failed`),
 * stopped because people stopped it (`stopped`: the issue closed, the label removed, a `task-stop`)
 * — or not taken now (`declined`: it is busy, or its key has not come yet), which hands the task
 * back to wait for a free Mate and never counts as a try. A change the Mate opens while on a task is
 * the task's change: HQ links them, since a Mate works one task at a time.
 */
export const MateTaskStateKind = Schema.Literals([
  "accepted",
  "working",
  "waiting",
  "done",
  "failed",
  "stopped",
  "declined",
]);
export type MateTaskStateKind = typeof MateTaskStateKind.Type;

/** How many follow-ups HQ keeps of one task, so the most a report names. */
export const MATE_TASK_MESSAGES_MAX = 200;

export const MateTaskReport = Schema.Struct({
  take: Schema.optionalKey(TakeNumber),
  taskId: TrimmedNonEmptyString,
  state: MateTaskStateKind,
  /** The conversation the Mate works it in, once it has one. */
  conversationId: Schema.optionalKey(TrimmedNonEmptyString),
  /**
   * Why it failed or stopped, in words a person reads; done, where it left its work undelivered
   * (never a plain done then).
   */
  detail: Schema.optionalKey(Schema.String),
  /** What it asks a person, while `waiting`: posted where the task came from. */
  question: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MATE_TASK_BODY_MAX))),
  /**
   * What its agent said last in the run that ended it, once `done`: its answer or what it did,
   * posted where the task came from. Absent where it said nothing then, and from an older Mate.
   */
  answer: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MATE_TASK_BODY_MAX))),
  /**
   * The follow-ups of this numbered giving the Mate has answered, a Retry's among them: `worked`
   * once a run that heard it ended, `refused` where the conversation or a limit turned it away for
   * good. Repeated until HQ has them; absent where there is none.
   */
  messages: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: TrimmedNonEmptyString.check(Schema.isMaxLength(300)),
        outcome: Schema.Literals(["worked", "refused"]),
      }),
    ).check(Schema.isMinLength(1), Schema.isMaxLength(MATE_TASK_MESSAGES_MAX)),
  ),
  /** What its model use cost so far, in US dollars, as the Mate's ledger counts it. */
  spentUsd: Schema.optionalKey(
    Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: TASK_SPENT_MAX })),
  ),
  /** How long its runs worked so far (never the wait between them), in milliseconds. */
  workedMs: Schema.optionalKey(
    Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: TASK_WORKED_MAX })),
  ),
});
export type MateTaskReport = typeof MateTaskReport.Type;

/**
 * Something said about a task after its Mate took it — a comment on its issue, a reply in its
 * thread, a review comment on its change, an edit of the issue — told to its Mate, which hears it
 * in the task's own conversation. Only what a person allowed to steer it said (HQ's gate).
 */
export const MateTaskMessage = Schema.Struct({
  /** HQ's id of the message: told twice, taken once. */
  id: TrimmedNonEmptyString,
  from: Schema.Literals(["comment", "reply", "review", "edit"]),
  author: Schema.NullOr(TrimmedNonEmptyString),
  text: Schema.String.check(Schema.isMaxLength(MATE_TASK_BODY_MAX)),
});
export type MateTaskMessage = typeof MateTaskMessage.Type;

/**
 * Where a task came from, in people's words: "acme/tea-shop#12", "#support on Slack", "#dev on
 * Discord", "the Sentry webhook", "the Weekly upkeep schedule", "ChatGPT", "a conversation", "the
 * Board" (who put it and whose Mate it was are names the reader's client knows, never the source).
 */
export function mateTaskSourceLabel(source: MateTaskSource): string {
  switch (source.kind) {
    case "github-issue":
      return `${source.repo}#${String(source.number)}`;
    case "slack-thread":
      return `#${source.channel} on Slack`;
    case "discord-thread":
      return `#${source.channel} on Discord`;
    case "webhook":
      return `the ${source.name} webhook`;
    case "schedule":
      return `the ${source.name} schedule`;
    case "assistant":
      return source.name;
    case "conversation":
      return "a conversation";
    case "board":
      return "the Board";
  }
}

/**
 * The way out to where a task came from, and the words on it; none for a schedule's, nor for a
 * conversation's (its way back is a route in Mate, open only to people with access to its Mate),
 * nor for one put on the Board directly or added by a connected assistant: it came from nowhere else.
 */
export function mateTaskSourceLink(
  source: MateTaskSource,
): { readonly url: string; readonly words: string } | null {
  switch (source.kind) {
    case "github-issue":
      return { url: source.url, words: "Open on GitHub" };
    case "slack-thread":
      return { url: source.url, words: "Open in Slack" };
    case "discord-thread":
      return { url: source.url, words: "Open in Discord" };
    case "webhook":
      return source.url === null ? null : { url: source.url, words: "Open" };
    case "schedule":
    case "conversation":
    case "board":
    case "assistant":
      return null;
  }
}

/**
 * Who asked, where the source knows: an issue's author, a message's sender. A person's put (from a
 * conversation or on the Board) names its putter by Zerops user id (`putBy`), which the reader's
 * client names.
 */
export function mateTaskSourceAuthor(source: MateTaskSource): string | null {
  return "author" in source ? source.author : null;
}

/**
 * The one conversation an automated Mate works every task in, each its own turn on a fresh agent
 * session: its person messages name their task (`taskId`), never the conversation.
 */
export const MATE_TASKS_CONVERSATION_ID = "tasks";

/**
 * What started the id of the conversation each task was worked in before a Mate worked them all in
 * one (the server's `taskConversationId`): those stay a task's own, as history.
 */
export const MATE_TASK_CONVERSATION_PREFIX = "task-";

/** Whether tasks are worked in the conversation: the Mate's one for them, or an older task's own. */
export function isMateTaskConversation(conversationId: string): boolean {
  return (
    conversationId === MATE_TASKS_CONVERSATION_ID ||
    conversationId.startsWith(MATE_TASK_CONVERSATION_PREFIX)
  );
}

/**
 * HQ's id of the task an older task's own conversation (`task-…`) is worked for, read back from
 * its id: the server named it by the task, every character a conversation id does not carry spelled out as
 * `.<hex>.`. `undefined` for any other conversation.
 */
export function mateTaskIdOfConversation(conversationId: string): string | undefined {
  if (!conversationId.startsWith(MATE_TASK_CONVERSATION_PREFIX)) return undefined;
  return conversationId
    .slice(MATE_TASK_CONVERSATION_PREFIX.length)
    .replace(/\.([0-9a-f]+)\./gu, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}
