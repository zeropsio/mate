/**
 * A Mate's attention: one value with its source's revision, which every
 * surface that marks a Mate as working, waiting on its person, or done reads. The same value comes
 * straight from an open Mate and, for one nobody has open, relayed by HQ; both paths go into one
 * reducer, where a value replaces another only by its revision (never by a clock, never by which
 * transport is live).
 *
 * - **Source:** the Mate's environment, its start epoch (counted and saved by the Mate, one more at
 *   each start), the incarnation of its attention (a new one each time the server starts, its
 *   revision starting again at 0) and the revision inside it, raised whenever anything else in the
 *   value changes — a new chat raises it even when no count moves. Inside one environment values
 *   order by epoch first, then by revision.
 * - **Counts** are whole; the id lists are cut at {@link MATE_ATTENTION_IDS_MAX} each, newest
 *   first, and `truncated` says that a list was.
 * - **Results** are ids only: whether a person has seen one is HQ's to compute from that person's
 *   acknowledgements; the Mate holds no "unseen" count.
 *
 * @module zeropsAttention
 */
import * as Schema from "effect/Schema";
import * as Effect from "effect/Effect";

import {
  EnvironmentId,
  IsoDateTime,
  NonNegativeInt,
  ThreadId,
  TrimmedNonEmptyString,
  TurnId,
  MessageId,
} from "./baseSchemas.ts";

/** The most ids each list of a Mate's attention carries. */
export const MATE_ATTENTION_IDS_MAX = 50;

export const MateAttentionSource = Schema.Struct({
  environmentId: EnvironmentId,
  /**
   * The Mate's start count inside its environment, saved beside the environment id and raised by
   * one at every start: a higher epoch is a later run, whatever reached a reader first. A Mate
   * that has not counted its starts yet supplies no epoch and decodes to the lowest, zero.
   */
  epoch: NonNegativeInt.pipe(Schema.withDecodingDefaultKey(Effect.succeed(0))),
  /** One run of the Mate's server: revisions order values only inside the same incarnation. */
  incarnation: TrimmedNonEmptyString,
  revision: NonNegativeInt,
});
export type MateAttentionSource = typeof MateAttentionSource.Type;

/** A chat's finished turn: the turn identifies the result, so a later one is a new result. */
export const MateAttentionResult = Schema.Struct({
  threadId: ThreadId,
  turnId: TurnId,
  completedAt: IsoDateTime,
});
export type MateAttentionResult = typeof MateAttentionResult.Type;

/**
 * What a chat waits on its person for: an approval, an answer, a proposed plan, or a failed turn —
 * the kinds a Mate's mark draws as "needs you" (`mateMarkStateForThreadStatus`).
 */
export const MateAttentionQuestionKind = Schema.Literals([
  "approval",
  "input",
  "planReady",
  "failed",
]);
export type MateAttentionQuestionKind = typeof MateAttentionQuestionKind.Type;

export const MateRestart = Schema.Struct({
  cause: Schema.Literals(["restarted", "replaced", "stopped", "redeployed"]),
  at: Schema.NullOr(IsoDateTime),
});
export type MateRestart = typeof MateRestart.Type;

export const MateInterruption = Schema.Struct({
  turnId: Schema.NullOr(TurnId),
  messageId: Schema.optionalKey(MessageId),
  restart: MateRestart,
  continuation: Schema.Literals(["manual", "requested", "automatic", "continued", "none"]),
}).check(
  Schema.makeFilter((item) => item.turnId !== null || item.messageId !== undefined, {
    message: "An interruption must name its turn or accepted message.",
  }),
);
export type MateInterruption = typeof MateInterruption.Type;
const isMateInterruption = Schema.is(MateInterruption);

/** Read typed restart evidence on a durable activity, never from its preview words. */
export function mateInterruptionOf(activity: {
  readonly kind: string;
  readonly payload: unknown;
}): MateInterruption | null {
  const payload = activity.payload;
  return activity.kind === "runtime.interrupted" &&
    typeof payload === "object" &&
    payload !== null &&
    "interruption" in payload &&
    isMateInterruption(payload.interruption)
    ? payload.interruption
    : null;
}

/** A chat waiting on its person, at the turn it waits in (none before its first). */
export const MateAttentionQuestion = Schema.Struct({
  threadId: ThreadId,
  kind: MateAttentionQuestionKind,
  interruption: Schema.optionalKey(MateInterruption),
  turnId: Schema.NullOr(TurnId),
  /** The open request it waits on, which tells two questions of one turn apart; none on a failure. */
  id: Schema.optionalKey(Schema.String),
});
export type MateAttentionQuestion = typeof MateAttentionQuestion.Type;

/**
 * A question to another Mate that stands on a card in a chat, for a person to send: HQ knows
 * whether somebody decided it and who may send it, so the Mate lists the card whatever became of it.
 * An undecided card older than the Mate's `MATE_ATTENTION_IDS_MAX` newest stands only in its chat.
 */
export const MateAttentionSend = Schema.Struct({
  /** The card's proposal, which HQ keeps the decision under. */
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  /** The asked Mate's project. */
  to: TrimmedNonEmptyString,
  since: IsoDateTime,
});
export type MateAttentionSend = typeof MateAttentionSend.Type;

/**
 * An open question about a repository's GitHub: where the code of `url` is kept (`origin`), or to
 * connect `repo` to GitHub (`mirror`). Where the Mate's own person may not answer it, HQ asks who may.
 */
export const MateAttentionRepo = Schema.Struct({
  /** The open request. */
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  on: Schema.Literals(["origin", "mirror"]),
  /** The application's repository. */
  repo: TrimmedNonEmptyString,
  url: Schema.optionalKey(TrimmedNonEmptyString),
  since: IsoDateTime,
});
export type MateAttentionRepo = typeof MateAttentionRepo.Type;

/**
 * Recurring work a chat proposes on a card, which its person neither made nor set aside there. HQ
 * knows whether the project holds a schedule by that name, so the Mate lists one that was made too.
 */
export const MateAttentionSchedule = Schema.Struct({
  /** The card, by its key in the chat. */
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  name: TrimmedNonEmptyString,
  /** When it would repeat; no zone where the press gives the person's. */
  rule: Schema.Struct({
    every: Schema.Literals(["day", "weekday", "week"]),
    /** 0 is Sunday. */
    day: Schema.optionalKey(NonNegativeInt),
    at: Schema.String,
    timeZone: Schema.optionalKey(Schema.String),
  }),
  since: IsoDateTime,
});
export type MateAttentionSchedule = typeof MateAttentionSchedule.Type;

/**
 * A release a chat asks for on its newest release card. HQ knows whether somebody answered it and
 * who may release, so the Mate lists the card whatever became of it.
 */
export const MateAttentionRelease = Schema.Struct({
  /** The card's proposal, which HQ keeps the decision under. */
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  since: IsoDateTime,
});
export type MateAttentionRelease = typeof MateAttentionRelease.Type;

/**
 * A change a chat proposes on a card a person decides, no send, schedule or release: what it would
 * act on, never its words or values. HQ knows whether somebody decided it, so a decided one is listed.
 */
export const MateAttentionProposal = Schema.Struct({
  /** The card's proposal, which HQ keeps the decision under. */
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  /** The item of the chat that shows the card. */
  itemId: TrimmedNonEmptyString,
  kind: Schema.Literals([
    "service.start",
    "service.restart",
    "service.stop",
    "domain.add",
    "env.set",
    "env.reveal",
    "access.set",
    "mcp.add",
  ]),
  /** The project it acts on; absent on `access.set`, which names `projectIds`. */
  projectId: Schema.optionalKey(TrimmedNonEmptyString),
  projectIds: Schema.optionalKey(Schema.Array(TrimmedNonEmptyString)),
  serviceId: Schema.optionalKey(TrimmedNonEmptyString),
  since: IsoDateTime,
});
export type MateAttentionProposal = typeof MateAttentionProposal.Type;

/** A provider that refused the organization's API key at the last run of a chat, and when. */
export const MateAttentionRefusedKey = Schema.Struct({
  /** As `OPENCODE_KEY_PROVIDERS` names it. */
  provider: TrimmedNonEmptyString,
  since: IsoDateTime,
});
export type MateAttentionRefusedKey = typeof MateAttentionRefusedKey.Type;

const atMostIds = Schema.isMaxLength(MATE_ATTENTION_IDS_MAX);

export const MateAttention = Schema.Struct({
  source: MateAttentionSource,
  /** The person's main chat (`resolvePrimaryConversation`); none before the first. */
  mainThreadId: Schema.NullOr(ThreadId),
  /** The person's newest chat, the last the Mate learned of; none before the first. */
  lastThreadId: Schema.NullOr(ThreadId),
  /** The person's chats the agent is on: connecting, working, monitoring. */
  working: NonNegativeInt,
  /** The person's chats waiting on them: every one {@link MateAttention.questions} would list. */
  waiting: NonNegativeInt,
  /** Finished turns of idle and failed chats, newest first. */
  results: Schema.Array(MateAttentionResult).check(atMostIds),
  /** Chats waiting on their person, the most recently moved first. */
  questions: Schema.Array(MateAttentionQuestion).check(atMostIds),
  /** Questions to other Mates on cards a person sends, the newest first; absent where none. */
  sends: Schema.optionalKey(Schema.Array(MateAttentionSend).check(atMostIds)),
  /** Open questions about a repository's GitHub, the newest first; absent where none. */
  repos: Schema.optionalKey(Schema.Array(MateAttentionRepo).check(atMostIds)),
  /** Schedules proposed on cards, the newest first; absent where none. */
  schedules: Schema.optionalKey(Schema.Array(MateAttentionSchedule).check(atMostIds)),
  /** Releases chats ask for, one a chat, the newest first; absent where none. */
  releases: Schema.optionalKey(Schema.Array(MateAttentionRelease).check(atMostIds)),
  /** Changes chats propose on cards, the newest first; empty once every chat was read and none does. */
  proposals: Schema.optionalKey(Schema.Array(MateAttentionProposal).check(atMostIds)),
  /** Providers that refuse the organization's key, each once; absent where none. */
  refusedKeys: Schema.optionalKey(Schema.Array(MateAttentionRefusedKey).check(atMostIds)),
  /** Whether a list was cut at {@link MATE_ATTENTION_IDS_MAX} or to fit the link's frame. */
  truncated: Schema.Boolean,
});
export type MateAttention = typeof MateAttention.Type;
