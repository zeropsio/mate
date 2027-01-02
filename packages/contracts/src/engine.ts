/**
 * The Mate engine's domain and event contracts.
 *
 * Ids are derived from their cause, never random: a retry or a restart derives the same id and
 * converges on the same row. Every stored event carries a schema version `v`; a reader decodes a
 * tag it does not know as `Unknown` (keeping its order and run) and refuses a known tag whose body
 * is damaged. Times are epoch milliseconds on the server clock; the wire adapter formats them.
 *
 * @module engine
 */
import { Says, May } from "./says.ts";
import { MateRestart } from "./zeropsAttention.ts";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import {
  CommandId,
  forwardCompatibleLiterals,
  ForwardCompatibleOptional,
  IsoDateTime,
  NonNegativeInt,
  PositiveInt,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { NotePicture } from "./assetReference.ts";
import { ProviderOptionSelection } from "./model.ts";
import {
  AgentAdmissionRefusal,
  BackgroundWork,
  ChangeStartVersion,
  ChatFileAttachment,
  ChatImageAttachment,
  LeaseAlias,
  ProviderInteractionMode,
  ProviderUserInputAnswers,
  RuntimeMode,
  ThreadLease,
  ThreadLiveStep,
  UserInputAttachments,
  ProviderApprovalOption,
} from "./orchestration.ts";
import { ThreadTokenUsageSnapshot, ToolPresentation } from "./providerRuntime.ts";
import { callFields } from "./engineCall.ts";
import { CrewRunId, CrewSeam, CrewTakeRefused, CrewTaskId } from "./zeropsCrew.ts";
import { MATE_TASK_BODY_MAX, MateTaskMessage, MateTaskSource, TakeNumber } from "./mateTask.ts";
import { MateMessageFrom, MateMessageItem } from "./mateMessage.ts";
import { MessageAbout } from "./messageAbout.ts";
import { CREW_SESSION_REASONS, CrewHandle, CrewId } from "./zeropsCrewStates.ts";

// ── ids ──────────────────────────────────────────────────────────────────────────────────────

const engineId = <Brand extends string>(brand: Parameters<typeof Schema.brand<Brand>>[0]) =>
  TrimmedNonEmptyString.pipe(Schema.brand<Brand>(brand));

export const ConversationId = engineId("EngineConversationId");
export type ConversationId = typeof ConversationId.Type;
export const RunId = engineId("EngineRunId");
export type RunId = typeof RunId.Type;
export const ItemId = engineId("EngineItemId");
export type ItemId = typeof ItemId.Type;
export const RequestId = engineId("EngineRequestId");
export type RequestId = typeof RequestId.Type;
export const EffectId = engineId("EngineEffectId");
export type EffectId = typeof EffectId.Type;
export const WakeId = engineId("EngineWakeId");
export type WakeId = typeof WakeId.Type;
export const SessionId = engineId("EngineSessionId");
export type SessionId = typeof SessionId.Type;
export const BootId = engineId("EngineBootId");
export type BootId = typeof BootId.Type;
/**
 * One turn the bridge reports on: the engine's handle for a message it sent (its run's id), or
 * the bridge's for a turn the agent opened itself. Every turn-scoped signal names one, so a late
 * signal lands on its own run.
 */
export const TurnHandle = TrimmedNonEmptyString.pipe(Schema.brand("TurnHandle"));
export type TurnHandle = typeof TurnHandle.Type;

/** `${conversation}/r/${ordinal}`: the conversation's n-th run. */
export const runId = (conversation: ConversationId, ordinal: number): RunId =>
  RunId.make(`${conversation}/r/${ordinal}`);
/** `${run}/i/${ordinal}`: the run's n-th item. */
export const itemId = (run: RunId, ordinal: number): ItemId => ItemId.make(`${run}/i/${ordinal}`);
/** Whether an id is an engine item's (`${run}/i/${ordinal}`), never a V1 message's. */
export const isEngineItemId = (id: string): boolean => /\/r\/\d+\/i\/\d+$/.test(id);
/** `${run}/q/${ordinal}`: the run's n-th request. */
export const requestId = (run: RunId, ordinal: number): RequestId =>
  RequestId.make(`${run}/q/${ordinal}`);
/** `${cause}/e/${kind}/${n}`: the n-th effect of a kind its cause asked for. */
export const effectId = (cause: string, kind: string, n: number): EffectId =>
  EffectId.make(`${cause}/e/${kind}/${n}`);
/** `${owner}/w/${kind}/${key}`: one wake per owner, kind and key; arming it again moves it. */
export const wakeId = (owner: ConversationId, kind: string, key: string): WakeId =>
  WakeId.make(`${owner}/w/${kind}/${key}`);

/** Epoch milliseconds on the server clock. */
export const Millis = Schema.Number;
export type Millis = typeof Millis.Type;

// ── forward compatibility ───────────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A union discriminated by `key` whose member set grows: a known discriminator decodes strictly
 * (a damaged body fails), an unknown one decodes to the fallback member built by `toFallback`.
 */
export const forwardCompatibleUnion = <
  const Members extends ReadonlyArray<Schema.Top>,
  Fallback extends Schema.Top,
>(options: {
  readonly key: string;
  readonly known: ReadonlyArray<string>;
  readonly members: Members;
  readonly fallback: Fallback;
  readonly toFallback: (raw: Record<string, unknown>, tag: string) => Fallback["Encoded"];
}) => {
  const known = new Set(options.known);
  const union = Schema.Union([...options.members, options.fallback]);
  return Schema.Unknown.pipe(
    Schema.decodeTo(
      union,
      SchemaTransformation.transform<(typeof union)["Encoded"], unknown>({
        decode: (raw) => {
          if (!isRecord(raw)) return raw as (typeof union)["Encoded"];
          const tag = raw[options.key];
          if (typeof tag !== "string" || known.has(tag)) return raw as (typeof union)["Encoded"];
          return options.toFallback(raw, tag);
        },
        encode: (value) => value,
      }),
    ),
  );
};

/** The member a newer build's union member decodes to: its kind kept as `type`. */
const unknownKind = Schema.Struct({ kind: Schema.Literal("unknown"), type: Schema.String });
const toUnknownKind = (_raw: Record<string, unknown>, type: string) => ({
  kind: "unknown" as const,
  type,
});

// ── owners ──────────────────────────────────────────────────────────────────────────────────

/**
 * Whose events a row of the engine's log is: a conversation's, a Mate's crew (its own `decide`,
 * one writer per crew), or the work HQ hands the Mate (`work/…`, its messages). An owner kind
 * from a newer build decodes as `unknown`.
 */
export const OWNER_KINDS = ["conversation", "crew", "work"] as const;
export const OwnerKind = forwardCompatibleLiterals(OWNER_KINDS);
export type OwnerKind = typeof OwnerKind.Type;

/**
 * A crew owner's id, `crew/<crew>`: each crew of a Mate writes its own stream. It lives in the
 * conversations' id space, so its events, effects and wakes derive their ids as a conversation's do;
 * a conversation is named by its thread or its crewmate (`crew-<crew>-<handle>-<n>`), never with a
 * slash, so none takes one.
 */
export const crewOwnerId = (crewId: string): ConversationId =>
  ConversationId.make(`crew/${crewId}`);

/** The crew a crew owner's id names. */
export const crewIdOfOwner = (ownerId: string): string => ownerId.slice("crew/".length);

// ── principals and actors ───────────────────────────────────────────────────────────────────

/** A relay keeps its authority even when the calling run lost its asker. */
const askedBy = Schema.optionalKey(Schema.NullOr(Schema.String));

/** Whose authority a run or an answer carries (D6). */
export const Principal = forwardCompatibleUnion({
  key: "kind",
  known: ["person", "crew", "standup", "task", "mate", "engine", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("person"), subject: Schema.String, askedBy }),
    Schema.Struct({ kind: Schema.Literal("crew"), startedBy: Schema.String, askedBy }),
    Schema.Struct({ kind: Schema.Literal("standup"), startedBy: Schema.String }),
    /**
     * A task from outside an automated Mate took (`MateTask`, by HQ's id): nobody is at the
     * keyboard, and its runs go on the organization's key, never on a person's sign-in.
     */
    Schema.Struct({
      kind: Schema.Literal("task"),
      taskId: Schema.String,
      take: Schema.optionalKey(TakeNumber),
    }),
    /**
     * A message another Mate of the same person sent (`MateMessage`, by HQ's id): nobody is at the
     * keyboard, and its run spends the agent login only where that login's signer is
     * `ownerUserId`, the owner HQ named for this Mate when it took the message.
     */
    Schema.Struct({
      kind: Schema.Literal("mate"),
      messageId: Schema.String,
      ownerUserId: Schema.String,
      askedBy,
    }),
    Schema.Struct({ kind: Schema.Literal("engine") }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type Principal = typeof Principal.Type;

/** Who made an item. */
export const ItemActor = forwardCompatibleUnion({
  key: "kind",
  known: ["mate", "helper", "person", "engine", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("mate") }),
    Schema.Struct({ kind: Schema.Literal("helper"), helperId: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("person"), principal: Principal }),
    Schema.Struct({ kind: Schema.Literal("engine") }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type ItemActor = typeof ItemActor.Type;

// ── runs ────────────────────────────────────────────────────────────────────────────────────

const RUN_STATES = ["queued", "admitted", "sending", "running", "waiting", "ended"] as const;
/** A run's state as this build's rules know it. */
export const RunState = Schema.Literals(RUN_STATES);
export type RunState = typeof RunState.Type;

/** What ended a run. */
/** Whose login admission refused a run for, and why; a reason a newer engine adds reads `unknown`. */
export const RunAdmissionRefusal = Schema.Struct({
  loginId: Schema.String,
  reason: forwardCompatibleLiterals(AgentAdmissionRefusal.fields.reason.literals),
});
export type RunAdmissionRefusal = typeof RunAdmissionRefusal.Type;

export const RunEnd = forwardCompatibleUnion({
  key: "kind",
  known: [
    "completed",
    "stopped",
    "failed",
    "crashed",
    "usage-limit",
    "cut-by-restart",
    "folded",
    "unknown",
  ],
  members: [
    Schema.Struct({ kind: Schema.Literal("completed") }),
    Schema.Struct({ kind: Schema.Literal("stopped"), by: Principal }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      /** Why, in words a person reads; empty where nothing said why (a V1 turn imported as error). */
      reason: Schema.String,
      next: Schema.NullOr(Schema.String),
      /** The login admission refused the run for, by id: that login's sign-in explains it. */
      admission: Schema.optionalKey(RunAdmissionRefusal),
      /**
       * Admission refused the run only for now (the door could not say in time, or the run waits
       * for a sign-in or the project's token): whoever sent it may send the same again.
       */
      forNow: Schema.optionalKey(Schema.Boolean),
    }),
    Schema.Struct({ kind: Schema.Literal("crashed"), reason: Schema.String }),
    Schema.Struct({
      kind: Schema.Literal("usage-limit"),
      resetsAt: Schema.NullOr(Millis),
      /** The driver of the session that was refused: whose limit it was, whatever runs later. */
      driver: Schema.optionalKey(Schema.String),
      /** The window that refused, as a person reads it ("5-hour", "7-day"), when the driver named one. */
      window: Schema.optionalKey(Schema.String),
    }),
    Schema.Struct({
      kind: Schema.Literal("cut-by-restart"),
      continuedBy: Schema.NullOr(RunId),
      restart: Schema.optionalKey(MateRestart),
      notContinued: Schema.optionalKey(Schema.String),
      /** What the platform said about the restart, shown to the person. */
      words: Schema.optionalKey(Schema.String),
    }),
    /**
     * A person's message queued behind a turn went with the messages queued after it, as one turn
     * of the run `into` (the last of them): it never had a turn of its own.
     */
    Schema.Struct({ kind: Schema.Literal("folded"), into: RunId }),
  ],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown"), type: Schema.String }),
  toFallback: (_raw, type) => ({ kind: "unknown" as const, type }),
});
export type RunEnd = typeof RunEnd.Type;

/**
 * A run admission refused over whose agent login it is — its sender is not the person signed in
 * to it (`not-permitted`), or nobody is on record for it (`unrecorded`): a fact about that one
 * attempt, never a failure of the conversation — no reader's row, status or notice turns on it.
 */
export const isRefusedAttempt = (end: RunEnd | null | undefined): boolean =>
  end?.kind === "failed" &&
  (end.admission?.reason === "not-permitted" || end.admission?.reason === "unrecorded");

/**
 * Who says a turn ended, as the bridge reports it:
 * - `agent`: the driver reported the end, and no Stop was asked;
 * - `stop-confirmed`: a Stop was asked and the agent itself acknowledged it;
 * - `stop-asked`: a Stop was asked and the end is local, without the agent confirming;
 * - `inferred-from-crash`: no terminal came; the process died or the session was found gone;
 * - `inferred-from-close`: the host closed the session with the turn open;
 * - `inferred-from-next-turn`: the driver opened another turn first.
 */
export const TURN_END_SOURCES = [
  "agent",
  "stop-confirmed",
  "stop-asked",
  "inferred-from-crash",
  "inferred-from-close",
  "inferred-from-next-turn",
] as const;
export const TurnEndSource = forwardCompatibleLiterals(TURN_END_SOURCES);
export type TurnEndSource = typeof TurnEndSource.Type;

/**
 * Who said the run ended: the bridge's word for its turn, or the engine inferring it from a
 * restart or from an effect that failed for good. `stop-unanswered`: the agent let its time to answer
 * a Stop pass, and the engine closed its session.
 */
export const RunEndSource = forwardCompatibleLiterals([
  ...TURN_END_SOURCES,
  "stop-unanswered",
  "inferred-from-restart",
  "inferred-from-effect",
]);
export type RunEndSource = typeof RunEndSource.Type;

/**
 * Why a run exists: a person's message, or a wake (`cause: "self"` for an agent-started turn), or
 * a turn the conversation had on the engine before this one, copied in as it ended (`imported`:
 * never sent, never woken, its requests never answerable).
 */
export const RunTrigger = forwardCompatibleUnion({
  key: "kind",
  known: ["person", "wake", "imported", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("person"), itemId: ItemId }),
    Schema.Struct({
      kind: Schema.Literal("wake"),
      cause: Schema.String,
      wakeId: Schema.NullOr(WakeId),
      /**
       * A turn the agent opened itself (`cause: "self"`): the background work (by `work` key)
       * whose end woke it, as the engine saw it end between turns, in the order it ended. Absent
       * where none did, and on a run recorded before the engine kept it: then nothing says what
       * woke it.
       */
      wokenBy: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
    Schema.Struct({
      kind: Schema.Literal("imported"),
      /** The engine the turn ran on (`v1`) and its id there; null for a message never sent. */
      from: Schema.String,
      turn: Schema.NullOr(Schema.String),
    }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type RunTrigger = typeof RunTrigger.Type;

/** The existing turn presentation, projected by the server; null when the end is unknown. */
export const RunTurnState = Schema.NullOr(
  forwardCompatibleLiterals(["running", "completed", "interrupted", "error"]),
);
export type RunTurnState = typeof RunTurnState.Type;

/** The current run's existing session presentation, excluding queued messages and background jobs. */
export const ConversationRunStatus = forwardCompatibleLiterals(["running", "error", "ready"]);

/**
 * The agent a run ran on, as the engine set it when the run's message went to a session or the
 * agent opened its turn: the session's driver, and whether it is another than the one the run
 * before it ran on (`switched`), which the engine knows of every run however few a client holds.
 */
export const RunAgent = Schema.Struct({ driver: Schema.String, switched: Schema.Boolean });
export type RunAgent = typeof RunAgent.Type;

/** A Draft a run is known to work on: its application, and its number there. */
export const RunDraft = Schema.Struct({ appId: TrimmedNonEmptyString, number: PositiveInt });
export type RunDraft = typeof RunDraft.Type;

/**
 * The wake (`RunTrigger.cause`) a merged Draft starts in the conversation that handed it over,
 * once main's previews run it. It joins no run, so the Draft it names leads its run's `about`.
 */
export const DRAFT_MERGED_WAKE = "draft-merged";

/**
 * The wake that starts a taken task's brief again after its person signed in again: it joins the
 * run the expired sign-in refused. Nobody wrote it, so its run holds no message of the person's.
 */
export const SIGNED_IN_WAKE = "signed-in";

/** Whether a run starts what a person sent: their message, or their brief after they signed in. */
export const startsForPerson = (trigger: RunTrigger): boolean =>
  trigger.kind === "person" || (trigger.kind === "wake" && trigger.cause === SIGNED_IN_WAKE);

/**
 * The due time of a wake that waits for something else: the next message, the archive's end, a
 * person's permission.
 */
export const HELD_FOR_SEND = Number.MAX_SAFE_INTEGER;

/**
 * Whether two names of a Draft are the same Draft: its application and its number there. A name
 * without an application (a push's, which names none) is the same only as another without one.
 */
export const sameRunDraft = (
  left: { readonly appId?: string | undefined; readonly number: number },
  right: { readonly appId?: string | undefined; readonly number: number },
): boolean => left.appId === right.appId && left.number === right.number;

/**
 * The Drafts a run is known to work on, each once, from exactly five sources: what the
 * run it joins (`joins`) worked on as this one was queued, whatever that run is; the Draft the
 * wake that queued it names (`WakeArmed.about`: a merged Draft's wake); each of its own
 * messages the agent took that names a Draft, its opening one and each steered into it: aimed at it
 * (from its card, a fix asked from a card or a refusal, a retry of a run that named it) or a notice
 * about it, never a message folded into another; when its message went into a turn filed
 * under another run (`TurnFiled`: Claude takes a message on its way into the turn a steer into that
 * run opened once its turn had ended), what that run was about; and each Draft a call of its own
 * took the copy of, or handed over (`RunNamedDraft`). The only answer every surface reads
 * of which Draft a run works on: a run nothing names a Draft for names none, never a guess. A Draft
 * is named with its application: a run about one application's Draft never names another's, which
 * a Mate moved between them may hold under the same number. Version rule: a server built before
 * wrote bare numbers, which name no application; a reader takes such an entry as naming no Draft.
 */
export const RunAbout = Schema.Array(Schema.Union([RunDraft, Schema.Number])).pipe(
  Schema.decodeTo(
    Schema.Array(RunDraft),
    SchemaTransformation.transform<ReadonlyArray<RunDraft>, ReadonlyArray<RunDraft | number>>({
      decode: (entries) => entries.filter((entry): entry is RunDraft => typeof entry !== "number"),
      encode: (drafts) => drafts,
    }),
  ),
);
export type RunAbout = typeof RunAbout.Type;

export const ConversationStands = Schema.Struct({
  says: Says,
  by: Schema.NullOr(Principal),
  turn: forwardCompatibleLiterals(["person", "mate", "nobody"]),
  may: Schema.Array(May),
  runsOn: Schema.NullOr(Schema.Struct({ now: Schema.Boolean, until: Schema.NullOr(IsoDateTime) })),
  about: RunAbout,
});
export type ConversationStands = typeof ConversationStands.Type;

/** A run as the engine projects it. */
export const Run = Schema.Struct({
  id: RunId,
  conversationId: ConversationId,
  ordinal: Schema.Int,
  seq: Schema.Int,
  rev: Schema.Int,
  trigger: RunTrigger,
  /** The run this one continues: a wake folds into the run it reports on, by fact. */
  joins: Schema.NullOr(RunId),
  principal: Principal,
  state: forwardCompatibleLiterals(RUN_STATES),
  /** A maintenance command (`/compact`, `/logout`): never continued after a restart. */
  maintenance: Schema.Boolean,
  waitingOn: Schema.NullOr(
    Schema.Struct({ kind: Schema.Literal("request"), requestId: RequestId }),
  ),
  /** `crew`: in a crewmate's conversation, whether its crew asked (`RunStopAsked`). */
  stopAsked: Schema.NullOr(
    Schema.Struct({ by: Principal, at: Millis, crew: Schema.optionalKey(Schema.Boolean) }),
  ),
  end: Schema.NullOr(RunEnd),
  endSource: Schema.NullOr(RunEndSource),
  sessionId: Schema.NullOr(SessionId),
  providerTurnId: Schema.NullOr(Schema.String),
  queuedAt: Millis,
  admittedAt: Schema.NullOr(Millis),
  startedAt: Schema.NullOr(Millis),
  endedAt: Schema.NullOr(Millis),
  /** "unresponsive": a mark, never an end. */
  unresponsiveSince: Schema.NullOr(Millis),
  /** The agent it ran on; absent until it reached one, and on a run recorded before the engine kept it. */
  agent: Schema.optionalKey(RunAgent),
  /** The Drafts it is known to work on (`RunAbout`); absent: none known. */
  about: Schema.optionalKey(RunAbout),
});
export type Run = typeof Run.Type;

/**
 * The earlier run a person's message waited behind, queued while it worked (started before it, not
 * yet ended): on an agent that takes a message only after its turn. Such a message is part of that
 * work, as one steered into it is: a line of that run's card, live and after a reload, and its run
 * draws on that card until a run of the card ended with an answer.
 */
export function queuedBehind<
  R extends {
    readonly ordinal: number;
    readonly queuedAt: number;
    readonly startedAt: number | null;
    readonly endedAt: number | null;
  },
>(runs: ReadonlyArray<R>, run: R): R | undefined {
  return runs.findLast(
    (earlier) =>
      earlier.ordinal < run.ordinal &&
      earlier.startedAt !== null &&
      earlier.startedAt < run.queuedAt &&
      (earlier.endedAt === null || earlier.endedAt > run.queuedAt),
  );
}

// ── crew on the record ──────────────────────────────────────────────────────────────────────

/**
 * What a crew card is for: a task's first turn, carrying it on in a new session, resolving a
 * merge's conflicts, fixing a failed check, reworking after a review, the lead's review or a
 * crewmate's question put to the lead, an answer (the lead's, or how a crewmate's request to show
 * its work on a dev service ended unshown), the lead's message to a crewmate, the one nudge after a
 * turn without a report, showing work on a dev service or giving it back, the lead's turn to
 * describe the Draft its run's work reached, and the crew's new task told to its lead.
 */
export const CREW_CARD_KINDS = [
  "task",
  "continue",
  "resolve",
  "fix",
  "rework",
  "review",
  "question",
  "answer",
  "message",
  "nudge",
  "claim-start",
  "claim-release",
  "run-end",
  "describe",
  /** A builder's own piece landed: its Mate opens a Draft of its own for it. */
  "draft",
  /** The crew's new task, told to its lead as the run for it begins. */
  "goal",
] as const;

/** Something a card names that a client can open. */
export const CrewCardLink = forwardCompatibleUnion({
  key: "kind",
  known: ["crewmate", "path", "commit", "host", "conversation", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("crewmate"), handle: CrewHandle }),
    Schema.Struct({ kind: Schema.Literal("path"), path: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("commit"), commit: TrimmedNonEmptyString }),
    Schema.Struct({ kind: Schema.Literal("host"), host: TrimmedNonEmptyString }),
    Schema.Struct({ kind: Schema.Literal("conversation"), conversationId: ConversationId }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type CrewCardLink = typeof CrewCardLink.Type;

const CrewRunHolding = Schema.Struct({ task: Schema.String, copy: Schema.NullOr(Schema.String) });

const CrewRunDraft = Schema.Struct({
  host: TrimmedNonEmptyString,
  branch: TrimmedNonEmptyString,
  head: TrimmedNonEmptyString,
  /** The open Draft the run worked in, its work now in `branch`; absent for a tree of its own. */
  number: Schema.optionalKey(PositiveInt),
});
export type CrewRunDraft = typeof CrewRunDraft.Type;

/**
 * The crew's end decision, carried by its report to the Mate that started the run. An end kind
 * from a newer build decodes as `unknown`.
 */
export const CrewRunEnd = forwardCompatibleUnion({
  key: "kind",
  known: ["draft", "no-draft", "not-finished", "unknown"],
  members: [
    Schema.Struct({
      kind: Schema.Literal("draft"),
      drafts: Schema.NonEmptyArray(CrewRunDraft),
      holding: Schema.Array(CrewRunHolding),
    }),
    Schema.Struct({ kind: Schema.Literal("no-draft") }),
    Schema.Struct({ kind: Schema.Literal("not-finished"), holding: Schema.Array(CrewRunHolding) }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type CrewRunEnd = typeof CrewRunEnd.Type;

/**
 * Where a landing of a run that did not finish stands: in the run's Draft, on a builder's own copy
 * the Draft does not hold it from yet (the crew's next run in it takes it there), or in a dev
 * service's tree on the branch it has checked out. A place from a newer build decodes as `unknown`.
 */
export const CrewLandedPlace = forwardCompatibleUnion({
  key: "kind",
  known: ["draft", "copy", "tree", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("draft"), number: PositiveInt, branch: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("copy"), copy: Schema.String, number: PositiveInt }),
    Schema.Struct({
      kind: Schema.Literal("tree"),
      host: Schema.NullOr(Schema.String),
      branch: Schema.NullOr(Schema.String),
    }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type CrewLandedPlace = typeof CrewLandedPlace.Type;

/**
 * A run's end, as its report to the Mate that started it carries it. `run` and `ask` name the run
 * and the crew-run card whose press started it, so the card's line finds its own report; a report
 * recorded before they were carried has neither. `crew` names the crew whose run it was, which the
 * report is headed by; a report recorded before it was carried names none. `places` says where each landing of a run that
 * did not finish stands, in `landed`'s order; a finished run's landings are in its Drafts, and a
 * report recorded before places were carried has none.
 */
export const CrewRunEndReceipt = Schema.Struct({
  run: Schema.optionalKey(CrewRunId),
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  crew: Schema.optionalKey(CrewId),
  /** The crew's name when the run ended: its report keeps it once the crew is renamed or gone. */
  crewName: Schema.optionalKey(TrimmedNonEmptyString),
  end: CrewRunEnd,
  landed: Schema.Array(Schema.String),
  /** Its lead's words as it finished the run: how the brief is met, or why nothing was needed. */
  summary: Schema.optionalKey(TrimmedNonEmptyString),
  places: Schema.optionalKey(
    Schema.Array(Schema.Struct({ task: Schema.String, place: CrewLandedPlace })),
  ),
});
export type CrewRunEndReceipt = typeof CrewRunEndReceipt.Type;

/**
 * A crew card: what the crew sent a conversation as a turn, typed on its `note` item so
 * a client draws it without reading the words the agent got.
 */
export const CrewCard = Schema.Struct({
  kind: forwardCompatibleLiterals(CREW_CARD_KINDS),
  /** `null` for a card about no task (showing work on dev). */
  taskId: Schema.NullOr(CrewTaskId),
  /** The task's `#N`; `null` with `taskId`. */
  number: Schema.NullOr(PositiveInt),
  /** The task's title, or the heading of a card about no task. */
  title: Schema.String,
  /**
   * The words the card exists for: the task's brief, the question, the answer, the failed check's
   * output, the review's note. Empty when its kind says it all.
   */
  why: Schema.String,
  /** The task's *Done when*; `null` when it has none, or the card is not a task's first. */
  doneWhen: Schema.NullOr(Schema.String),
  links: Schema.Array(CrewCardLink),
  /**
   * What somebody wrote to the crewmate that goes with a card the crew wrote: their words, and how
   * many pictures and files came with them. Absent: the card brings no such words.
   */
  said: Schema.optionalKey(
    Schema.Struct({ text: Schema.String, pictures: NonNegativeInt, files: NonNegativeInt }),
  ),
  /** A run's end report uses the same note as a task card. */
  runEnd: Schema.optionalKey(CrewRunEndReceipt),
});
export type CrewCard = typeof CrewCard.Type;

/** A crew seam as a `crew.seam` marker holds it: a seam from a newer build decodes as unknown. */
export const RecordedCrewSeam = forwardCompatibleUnion({
  key: "seam",
  known: ["landed", "closed", "saved", "stint", "swept", "unknown"],
  members: CrewSeam.members,
  fallback: Schema.Struct({ seam: Schema.Literal("unknown"), type: Schema.String }),
  toFallback: (_raw, type) => ({ seam: "unknown" as const, type }),
});
export type RecordedCrewSeam = typeof RecordedCrewSeam.Type;

// ── items ───────────────────────────────────────────────────────────────────────────────────

/**
 * What a person's message carries besides its text: a picture as main's chat attachment, its
 * bytes held by the asset store and referenced by occurrence. A newer build's kind of
 * attachment decodes as `unknown`, keeping its type.
 */
export const PersonAttachment = forwardCompatibleUnion({
  key: "type",
  known: ["image", "file", "unknown"],
  members: [ChatImageAttachment, ChatFileAttachment],
  fallback: Schema.Struct({ type: Schema.Literal("unknown"), was: Schema.String }),
  toFallback: (_raw, was) => ({ type: "unknown" as const, was }),
});
export type PersonAttachment = typeof PersonAttachment.Type;

/** Background work's kinds and states, as the bridge reports them. */
export const WORK_KINDS = ["helper", "shell", "monitor", "other"] as const;
export const WORK_STATUSES = [
  "running",
  "waiting",
  "idle",
  "completed",
  "failed",
  "stopped",
  /** Still running when its session closed: nothing can report its end. */
  "lost",
] as const;
/** The states after which background work never reports again. */
export const WORK_ENDED: ReadonlySet<string> = new Set(["completed", "failed", "stopped", "lost"]);
/**
 * The states in which background work keeps its conversation working: it runs, or waits on the
 * person. An idle helper finished its turn and rests until it is addressed again (Codex's
 * `collabAgent` idle): it does nothing, so no conversation works on it, and the server and every
 * client read the same set, so nothing reads as working with nothing to name.
 */
export const WORK_ALIVE: ReadonlySet<string> = new Set(["running", "waiting"]);

/**
 * How background work not yet ended ends when its session closes, by its status: work alive
 * (`WORK_ALIVE`) never reports any more, so it ends stopped where a person's Stop closed the
 * session and lost otherwise; a resting helper reported as it came to rest, so it ends completed.
 */
export const workEndAtClose = (status: string, byStop: boolean): "completed" | "stopped" | "lost" =>
  WORK_ALIVE.has(status) ? (byStop ? "stopped" : "lost") : "completed";

/**
 * What a person's message is about (`MessageAbout`) as it is read back on the person item: one a
 * later engine adds reads as `unknown`, never a refusal, so a new kind never makes a message
 * unreadable to an older client.
 */
export const ItemAbout = forwardCompatibleUnion({
  key: "kind",
  known: ["change"],
  members: [MessageAbout],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown") }),
  toFallback: () => ({ kind: "unknown" as const }),
});
export type ItemAbout = typeof ItemAbout.Type;

/**
 * Where a person item's task came from (`MateTaskSource`) as it is read back: a source kind a
 * later engine or HQ adds reads as `unknown` (its kind kept as `type`), never a refusal, so a new
 * kind never makes the message unreadable to an older client, which draws it as a plain message.
 */
export const ItemTaskSource = forwardCompatibleUnion({
  key: "kind",
  known: MateTaskSource.members.map((member) => member.fields.kind.literal),
  members: [MateTaskSource],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type ItemTaskSource = typeof ItemTaskSource.Type;

/**
 * The comment on a change whose reply the agent was asked for with this message: only a run whose message says so has
 * its last words posted, under that comment alone. Absent: no reply was asked for.
 */
const replyTo = Schema.optionalKey(TrimmedNonEmptyString);

/**
 * Where a person item came from, one member per source, each with what that source brings. A kind
 * a later engine adds reads as `unknown` (its kind kept as `type`), never a refusal, so a new
 * source never makes the message unreadable to an older client, which draws it as the person's.
 */
export const ItemFrom = forwardCompatibleUnion({
  key: "kind",
  known: ["person", "aimed", "task", "task-message", "mate", "answer"],
  members: [
    /** Typed by the person, nothing else with it: the only message a queue folds into another. */
    Schema.Struct({ kind: Schema.Literal("person") }),
    /** The person's, aimed by a page or a press; at least one of its fields is there. */
    Schema.Struct({
      kind: Schema.Literal("aimed"),
      /**
       * Sent by a press on a page for the person (an ask a side panel wrote), not typed by them:
       * it is never the conversation's subject.
       */
      panel: Schema.optionalKey(Schema.Literal(true)),
      /**
       * Sent to be put on the Board (Put on board, `/board`): its Mate proposes it as a task and
       * does not start it. Its bubble says so.
       */
      board: Schema.optionalKey(Schema.Literal(true)),
      /** Written and sent by the Mate for the person on a voice call: its bubble says so. */
      call: Schema.optionalKey(Schema.Literal(true)),
      /**
       * The Draft the person aimed it at from its card, or a fix asked of it: the turn it starts
       * names that Draft from its first second.
       */
      about: Schema.optionalKey(ItemAbout),
    }),
    /** A task's brief, or a word on a task, for the Mate that works it. */
    Schema.Struct({
      kind: Schema.Literal("task"),
      /**
       * HQ's id of the task (`MateTask.id`). The Mate works every automated task in one
       * conversation (`MATE_TASKS_CONVERSATION_ID`), so the message names its task; absent: one
       * from before, whose conversation names it.
       */
      taskId: Schema.optionalKey(TrimmedNonEmptyString),
      /**
       * The issue it brings, drawn as a card. Its words are the brief the agent got, never the
       * person's; absent: a word on the task, not its brief.
       */
      source: Schema.optionalKey(ItemTaskSource),
      /**
       * With `source`: the asker's own words, as they wrote them where they asked, drawn as theirs
       * above the conversation's first run. Absent: the ask had no text, or its Mate predates it.
       */
      ask: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MATE_TASK_BODY_MAX))),
      /** The take of the task it is the brief of: what its card's Mark done and Put back name. */
      take: Schema.optionalKey(TakeNumber),
      /** The Take named a crew that did not take it, so this Mate does it alone: its card says why. */
      crewRefused: Schema.optionalKey(CrewTakeRefused),
    }),
    /**
     * Something said about a task its Mate took (`MateTaskMessage`: a comment on its issue, a
     * reply in its thread, a review comment, an edit): drawn as its author's, from where they said
     * it. Its words are what the agent got.
     */
    Schema.Struct({
      kind: Schema.Literal("task-message"),
      taskId: Schema.optionalKey(TrimmedNonEmptyString),
      message: MateTaskMessage,
      replyTo,
    }),
    /**
     * Sent by another Mate of the same person (`MateMessageItem`): drawn as that Mate's row, never
     * as the person's. Its words are the sending Mate's.
     */
    Schema.Struct({ kind: Schema.Literal("mate"), message: MateMessageItem, replyTo }),
    /**
     * The person's answer to a question its agent asked by message: the answer stands on that
     * question's record, as one given on its card does, and the message draws nothing of its own.
     */
    Schema.Struct({ kind: Schema.Literal("answer"), request: RequestId }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type ItemFrom = typeof ItemFrom.Type;

/** HQ's id of the task a person item is for: a task's brief or a word on it; none for any other. */
export const taskIdFrom = (from: ItemFrom | undefined): string | undefined =>
  from?.kind === "task" || from?.kind === "task-message" ? from.taskId : undefined;

/** The keys a person item said its source in before `from` held it. */
const OLD_FROM_KEYS = [
  "fromPanel",
  "forBoard",
  "about",
  "task",
  "taskAsk",
  "taskId",
  "taskMessage",
  "mateMessage",
] as const;

/**
 * A person body said in the eight keys it had before `from`, with its source in one tagged `from`
 * and the eight keys gone: another Mate's message, a word on a task, a task's brief, a message a page
 * or a press aimed, else one the person typed. A body that has `from` already is left as it is.
 * The store's migration 17 moves stored bodies with it, and the web reads a Mate older than `from`
 * with it (`ItemBody`) until no Mate is.
 */
export const personBodyWithFrom = (body: Record<string, unknown>): Record<string, unknown> => {
  if ("from" in body) return body;
  const kept = Object.fromEntries(
    Object.entries(body).filter(([key]) => !(OLD_FROM_KEYS as ReadonlyArray<string>).includes(key)),
  );
  const taskId = body.taskId === undefined ? {} : { taskId: body.taskId };
  const from =
    body.mateMessage !== undefined
      ? { kind: "mate", message: body.mateMessage }
      : body.taskMessage !== undefined
        ? { kind: "task-message", ...taskId, message: body.taskMessage }
        : body.task !== undefined || body.taskAsk !== undefined || body.taskId !== undefined
          ? {
              kind: "task",
              ...taskId,
              ...(body.task === undefined ? {} : { source: body.task }),
              ...(body.taskAsk === undefined ? {} : { ask: body.taskAsk }),
            }
          : body.fromPanel === true || body.forBoard === true || body.about !== undefined
            ? {
                kind: "aimed",
                ...(body.fromPanel === true ? { panel: true } : {}),
                ...(body.forBoard === true ? { board: true } : {}),
                ...(body.about === undefined ? {} : { about: body.about }),
              }
            : { kind: "person" };
  return { ...kept, from };
};

/** A film an answer shows, kept with it. Apart from the pictures: its size is not known. */
const NoteFilm = Schema.Struct({
  /** As the text names it, its escapes decoded. */
  target: Schema.String,
  /** The bytes the answer showed (`mate-asset:<id>`). */
  asset: Schema.String,
});
export type NoteFilm = typeof NoteFilm.Type;

const itemBodyFields = {
  person: {
    text: Schema.String,
    /** Pictures by reference (their asset occurrence) and files by id, never bytes. */
    attachments: Schema.Array(PersonAttachment),
    /**
     * In a crewmate's conversation: what its author wrote of `text`, where their crew sent other
     * words along. The crew keeps those itself, so this alone is the author's to have back.
     */
    own: Schema.optionalKey(
      Schema.Struct({ text: Schema.String, attachments: Schema.Array(PersonAttachment) }),
    ),
    sendId: CommandId,
    /** Who or what the message came from, and what came with it (`ItemFrom`). */
    from: ItemFrom,
    /**
     * It stands, and runs, as this queued item, drawn there alone, not also in the turn it was sent
     * into: the agent moved it behind that turn (`queue_after_this`), or, with its delivery
     * `unknown`, the turn's session ended before the agent took it and it goes again.
     */
    movedTo: Schema.optionalKey(ItemId),
    /**
     * Where its words were first sent, on the copy that goes again after its session ended before
     * the agent took it: the conversation shows and orders it there.
     */
    first: Schema.optionalKey(Schema.Struct({ seq: Schema.Int, at: Millis })),
    /**
     * Its words are in its author's composer (`TakeBack`): left unread by a Stop, or `back`. Drawn
     * nowhere, for no agent had it. A Try again that says it takes it off.
     */
    takenBack: Schema.optionalKey(Schema.Literal(true)),
    /**
     * Its run ended before any agent had it: its words are its author's, until a composer took them
     * (`takenBack`). `by`: whose Stop it was, null where admission or its session refused it.
     */
    back: Schema.optionalKey(
      Schema.Struct({
        why: forwardCompatibleLiterals(["refused", "withdrawn", "stopped"]),
        by: Schema.NullOr(Principal),
        at: Millis,
      }),
    ),
    delivery: Schema.Struct({
      /** `unknown`: a restart cut its send mid-flight; it may or may not have arrived. */
      state: forwardCompatibleLiterals(["queued", "delivered", "steered", "refused", "unknown"]),
      at: Schema.NullOr(Millis),
      /** Queued, though its run began: the agent's own turn is that run, and its words wait to be let in. */
      inTurn: Schema.optionalKey(Schema.Literal(true)),
      /** Steered: when the agent's model took it, as its driver reported (Claude); absent until then. */
      takenAt: Schema.optionalKey(Millis),
      /** Steered and refused or unknown: why its steer did not reach the agent, in the driver's words. */
      why: Schema.optionalKey(Schema.String),
      /**
       * Steered into a turn the person stopped before its agent took it, as the engine judged at the
       * Stop, on a driver that reports pickup (Claude): the Stop cancelled it, so it was never read.
       * `waits` while the person may take it back (`TakeBack`); `lapsed` once a later run was
       * queued, when it stays as it was.
       */
      unread: Schema.optionalKey(Schema.Literals(["waits", "lapsed"])),
      /** In a crewmate's conversation: unread, and its crew sends it again, so its author need not. */
      crew: Schema.optionalKey(Schema.Literal(true)),
    }),
  },
  note: {
    text: Schema.String,
    streaming: Schema.Boolean,
    /** The plan the agent proposed: an answer to its person whatever follows it in the run. */
    answer: Schema.Boolean,
    /** The crew's card, on a note the crew sent as a turn. */
    card: Schema.optionalKey(CrewCard),
    /** The pictures its text shows that were kept with it, each by the target the text names. */
    pictures: Schema.optionalKey(Schema.Array(NotePicture)),
    /** The films its text shows that were kept with it, likewise. */
    films: Schema.optionalKey(Schema.Array(NoteFilm)),
  },
  thought: { preview: Schema.String, length: Schema.Int, streaming: Schema.Boolean },
  call: {
    step: Schema.String,
    tool: Schema.Struct({ name: Schema.String, server: Schema.optionalKey(Schema.String) }),
    words: Schema.NullOr(Schema.String),
    state: forwardCompatibleLiterals([
      "running",
      "done",
      "failed",
      "declined",
      "stopped",
      "unreturned",
    ]),
    endedAt: Schema.NullOr(Millis),
    /** How the call presents itself, as its agent said: an MCP tool's title and server. */
    presentation: Schema.optionalKey(ToolPresentation),
    ...callFields,
  },
  request: { requestId: RequestId },
  /** Background work the agent started (a helper, a shell, a monitor), under the run it served. */
  work: {
    work: Schema.String,
    workKind: forwardCompatibleLiterals(WORK_KINDS),
    status: forwardCompatibleLiterals(WORK_STATUSES),
    title: Schema.NullOr(Schema.String),
    /** The call that started it: the command sent to the background, the helper's launch. */
    call: Schema.optionalKey(ItemId),
    /**
     * Its agent's own id for it: the id a command's output names as it goes to the background
     * (Claude Code's `running in background with ID: …`), so a client finds the command it is
     * the job of where no call is linked. Absent: its agent named none, or its Mate is older.
     */
    native: Schema.optionalKey(Schema.String),
    /** What it said as it ended, in a line: `Background command "…" failed with exit code 3`. */
    report: Schema.optionalKey(Schema.String),
    /**
     * When the engine learned it ended (finished, failed, stopped, lost) or came to rest (idle).
     * Absent: while it works.
     */
    endedAt: Schema.optionalKey(Millis),
    /**
     * Its agent can stop it alone, its run going on (`EngineStopInput.work`). Absent: only a Stop of
     * the whole conversation stops it, it ended, or its Mate is older than this.
     */
    stoppable: Schema.optionalKey(Schema.Literal(true)),
  },
  context: { notes: Schema.Array(Schema.String) },
  marker: {
    marker: Schema.Struct({
      kind: Schema.String,
      reason: Schema.optionalKey(Schema.String),
      model: Schema.optionalKey(Schema.String),
      /** A crew seam's facts, on a marker of kind `crew.seam`. */
      seam: Schema.optionalKey(RecordedCrewSeam),
      /**
       * On a marker of kind `mate.answer`: the note that went back to another Mate as the answer to
       * its message (`MateMessage`, by HQ's id), and that Mate as the message named it;
       * `followUp` where it went as a later follow-up to that answer, not the answer itself.
       */
      answer: Schema.optionalKey(
        Schema.Struct({
          messageId: Schema.String,
          item: ItemId,
          to: MateMessageFrom,
          followUp: Schema.optionalKey(Schema.Literal(true)),
        }),
      ),
    }),
  },
} as const;
const unknownItemFields = { type: Schema.String, summary: Schema.NullOr(Schema.String) };
const itemKinds = [...Object.keys(itemBodyFields), "unknown"];

const ItemBodyNow = forwardCompatibleUnion({
  key: "kind",
  known: itemKinds,
  members: [
    Schema.Struct({ kind: Schema.Literal("person"), ...itemBodyFields.person }),
    Schema.Struct({ kind: Schema.Literal("note"), ...itemBodyFields.note }),
    Schema.Struct({ kind: Schema.Literal("thought"), ...itemBodyFields.thought }),
    Schema.Struct({ kind: Schema.Literal("call"), ...itemBodyFields.call }),
    Schema.Struct({ kind: Schema.Literal("request"), ...itemBodyFields.request }),
    Schema.Struct({ kind: Schema.Literal("work"), ...itemBodyFields.work }),
    Schema.Struct({ kind: Schema.Literal("context"), ...itemBodyFields.context }),
    Schema.Struct({ kind: Schema.Literal("marker"), ...itemBodyFields.marker }),
  ],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown"), ...unknownItemFields }),
  toFallback: (raw, type) => ({
    kind: "unknown" as const,
    type,
    summary: typeof raw.summary === "string" ? raw.summary : null,
  }),
});
/**
 * A person body or item from a Mate older than `from` says its source in the eight keys it had: it
 * reads as the `from` they say (`personBodyWithFrom`), never as typed or unreadable. Read by both
 * `ItemBody` and the clients' `Item`. Goes once no Mate is older.
 */
const olderMateFrom = SchemaTransformation.transform<unknown, unknown>({
  decode: (raw) => (isRecord(raw) && raw.kind === "person" ? personBodyWithFrom(raw) : raw),
  encode: (value) => value,
});
/** What an item is, without where it sits: the part a driver's signal carries. */
export const ItemBody = Schema.Unknown.pipe(Schema.decodeTo(ItemBodyNow, olderMateFrom));
export type ItemBody = typeof ItemBody.Type;

const itemBaseFields = {
  id: ItemId,
  conversationId: ConversationId,
  runId: Schema.NullOr(RunId),
  /** Conversation sequence at creation: THE order. */
  seq: Schema.Int,
  /** Conversation sequence of its latest change. */
  rev: Schema.Int,
  at: Millis,
  by: ItemActor,
  /**
   * The wire cut the item to its budget: which part, and how long it is whole (UTF-8 bytes). The
   * whole part is read on demand; a stored item never carries it.
   */
  cut: Schema.optionalKey(Schema.Struct({ part: Schema.String, total: Schema.Int })),
};

const ItemNow = forwardCompatibleUnion({
  key: "kind",
  known: itemKinds,
  members: [
    Schema.Struct({ ...itemBaseFields, kind: Schema.Literal("person"), ...itemBodyFields.person }),
    Schema.Struct({ ...itemBaseFields, kind: Schema.Literal("note"), ...itemBodyFields.note }),
    Schema.Struct({
      ...itemBaseFields,
      kind: Schema.Literal("thought"),
      ...itemBodyFields.thought,
    }),
    Schema.Struct({ ...itemBaseFields, kind: Schema.Literal("call"), ...itemBodyFields.call }),
    Schema.Struct({
      ...itemBaseFields,
      kind: Schema.Literal("request"),
      ...itemBodyFields.request,
    }),
    Schema.Struct({ ...itemBaseFields, kind: Schema.Literal("work"), ...itemBodyFields.work }),
    Schema.Struct({
      ...itemBaseFields,
      kind: Schema.Literal("context"),
      ...itemBodyFields.context,
    }),
    Schema.Struct({ ...itemBaseFields, kind: Schema.Literal("marker"), ...itemBodyFields.marker }),
  ],
  fallback: Schema.Struct({
    ...itemBaseFields,
    kind: Schema.Literal("unknown"),
    ...unknownItemFields,
  }),
  toFallback: (raw, type) => ({
    id: raw.id as string,
    conversationId: raw.conversationId as string,
    runId: (raw.runId ?? null) as string | null,
    seq: raw.seq as number,
    rev: raw.rev as number,
    at: raw.at as number,
    by: raw.by as ItemActor,
    ...(isRecord(raw.cut) ? { cut: raw.cut as { part: string; total: number } } : {}),
    kind: "unknown" as const,
    type,
    summary: typeof raw.summary === "string" ? raw.summary : null,
  }),
});
/** An item of the conversation's record, flattened as the clients read it (`olderMateFrom`). */
export const Item = Schema.Unknown.pipe(Schema.decodeTo(ItemNow, olderMateFrom));
export type Item = typeof Item.Type;

// ── requests ────────────────────────────────────────────────────────────────────────────────

/** The starting choices as zcp offered them on an acquire. */
export const StartAskValue = Schema.Struct({
  id: TrimmedNonEmptyString,
  repo: TrimmedNonEmptyString,
  /** The new work the question is about, in the agent's few words; absent from a zcp that sends none. */
  work: Schema.optionalKey(TrimmedNonEmptyString),
  /** The branch the asking acquire named, which an acquire of it starts; absent from a zcp that sends none. */
  branch: Schema.optionalKey(TrimmedNonEmptyString),
  candidates: Schema.Array(
    Schema.Struct({
      ...ChangeStartVersion.fields,
      title: Schema.String,
      authorUserId: Schema.NullOr(Schema.String),
      acceptedAt: IsoDateTime,
    }),
  ),
  likely: Schema.optionalKey(Schema.Union([Schema.Literal("main"), PositiveInt])),
  reason: Schema.optionalKey(Schema.Literals(["same-files", "nothing-in-common"])),
  /**
   * Why zcp asks where the work goes (zcp spec-mate, placement): it needs an open Draft's code, it
   * touches an open Draft's files, or it would end a Draft's standing Accept
   * (`set-to-merge`, whatever that Accept merges). Absent from a zcp
   * without the `place` capability, which offers only `candidates`.
   */
  why: Schema.optionalKey(Schema.Literals(["needs", "same-files", "set-to-merge"])),
  /**
   * The places zcp admits, in its order, which the card offers instead of `candidates`: into Draft
   * `change`, a Draft of its own on `change`'s Accepted `version` (without one: once a person
   * Accepts its current revision), or from main, `without` naming the Drafts it will not show.
   */
  places: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ place: Schema.Literal("into"), change: PositiveInt }),
        Schema.Struct({
          place: Schema.Literal("on"),
          change: PositiveInt,
          version: Schema.optionalKey(PositiveInt),
        }),
        Schema.Struct({
          place: Schema.Literal("main"),
          without: Schema.optionalKey(Schema.Array(PositiveInt)),
        }),
      ]),
    ),
  ),
});
export type StartAskValue = typeof StartAskValue.Type;
export type StartPlace = NonNullable<StartAskValue["places"]>[number];
export type StartAnswer = "main" | `change:${number}@${number}` | `into:${number}`;

/** The Draft an "Add to" answer names; none for any other words. */
export const startAnswerInto = (answer: string): number | undefined => {
  const match = /^into:([1-9]\d*)$/u.exec(answer);
  return match === null ? undefined : Number(match[1]);
};

export const startChangeAnswer = ({
  number,
  version,
}: ChangeStartVersion): `change:${number}@${number}` => `change:${number}@${version}`;

/** The change and accepted version an answer names; none for main and for any other words. */
export const startAnswerChange = (answer: string): ChangeStartVersion | undefined => {
  const match = /^change:([1-9]\d*)@([1-9]\d*)$/u.exec(answer);
  return match === null ? undefined : { number: Number(match[1]), version: Number(match[2]) };
};

export const RequestAsk = forwardCompatibleUnion({
  key: "kind",
  known: [
    "approval",
    "question",
    "vault",
    "secret",
    "origin",
    "mirror",
    "github-send",
    "start",
    "board",
    "board-plan",
    "plan",
    "unknown",
  ],
  members: [
    Schema.Struct({
      kind: Schema.Literal("approval"),
      requestKind: Schema.String,
      detail: Schema.String,
      /** The app it asks to use; absent, its agent named none or the record is older. */
      appName: Schema.optionalKey(Schema.String),
      /** The answers its agent offers, each with what it reaches; absent, how far a standing one reaches is not known. */
      options: Schema.optionalKey(Schema.Array(ProviderApprovalOption)),
    }),
    Schema.Struct({
      kind: Schema.Literal("question"),
      questions: Schema.Array(Schema.Unknown),
      dismissible: Schema.Boolean,
    }),
    Schema.Struct({
      kind: Schema.Literal("vault"),
      key: Schema.String,
      scope: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("shared") }),
        Schema.Struct({ kind: Schema.Literal("service"), hostname: Schema.String }),
      ]),
      sensitive: Schema.Boolean,
      /** What it is for, in the agent's words: one line ("for checkout"). */
      reason: Schema.NullOr(Schema.String),
      /** What it is, in people's words ("Stripe secret key"); absent from an older zcp. */
      label: Schema.optionalKey(Schema.String),
      /** It asks for a new value of a key that holds one; absent where the asking build kept neither. */
      replace: Schema.optionalKey(Schema.Boolean),
    }),
    /**
     * A secret the agent asks the person for in its application's stage or production
     * (`zerops_propose_env secret=true`): its own kind, so a client that cannot write that
     * project's vault reads it as unknown and offers nothing. Written hidden with the person's own
     * access to `environment`'s project, then `restart`'s services restarted; `generate`, a
     * preprocessor directive, has the card make a random value at the press. Never a value.
     */
    Schema.Struct({
      kind: Schema.Literal("secret"),
      key: Schema.String,
      scope: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("shared") }),
        Schema.Struct({ kind: Schema.Literal("service"), hostname: Schema.String }),
      ]),
      reason: Schema.NullOr(Schema.String),
      label: Schema.optionalKey(Schema.String),
      environment: Schema.Struct({
        kind: Schema.Literals(["stage", "production"]),
        projectId: Schema.String,
        name: Schema.String,
      }),
      restart: Schema.optionalKey(
        Schema.Array(Schema.Struct({ serviceId: Schema.String, hostname: Schema.String })),
      ),
      generate: Schema.optionalKey(Schema.String),
    }),
    /**
     * A repository the agent asks the person about: its address, the HQ repository the pair will
     * wire, and why. The person picks where its code is kept — on GitHub, mounted through the
     * organization's GitHub app, or in Mate; the agent never hears a token.
     */
    Schema.Struct({
      kind: Schema.Literal("origin"),
      url: Schema.String,
      repo: Schema.String,
      reason: Schema.NullOr(Schema.String),
      /** The branch or tag the person named; absent for the repository's default branch. */
      ref: Schema.optionalKey(Schema.String),
    }),
    /**
     * A code repository the agent asks the person to connect to GitHub, and why. The person picks
     * the GitHub repository on its card; the ask is done when HQ shows the repository's remote.
     */
    Schema.Struct({
      kind: Schema.Literal("mirror"),
      repo: Schema.String,
      reason: Schema.NullOr(Schema.String),
    }),
    /**
     * One change the agent asks the person to send to GitHub once, as one pull request
     * (`zerops_mirror action=send`): the code repository and change, the commit it stood at there
     * when asked (`head`; the card sends the change as it stands at the press), the branch and the pull request's title and description as the
     * agent proposes them, the GitHub repository it suggests and why. The person picks the GitHub
     * repository and presses; HQ pushes. Nothing stays connected, and no token reaches the agent.
     */
    Schema.Struct({
      kind: Schema.Literal("github-send"),
      repo: Schema.String,
      change: PositiveInt,
      head: Schema.String,
      branch: Schema.String,
      title: Schema.String,
      body: Schema.String,
      repository: Schema.NullOr(Schema.String),
      reason: Schema.NullOr(Schema.String),
    }),
    Schema.Struct({ kind: Schema.Literal("start"), start: StartAskValue }),
    /**
     * Work the agent proposes to put on its application's Board (`zerops_board_propose`): a title
     * and a self-contained brief, which the person may edit on its card before their client puts it
     * on the Board as them. The agent never writes a task.
     */
    Schema.Struct({
      kind: Schema.Literal("board"),
      title: Schema.String,
      brief: Schema.String,
      /**
       * Proposed for another Mate (the Chief's): that Mate by its project and the name the agent
       * said, whose application's Board the task goes on, put for it; absent: this Mate's own.
       */
      for: Schema.optionalKey(Schema.Struct({ projectId: Schema.String, mateName: Schema.String })),
    }),
    /**
     * A plan the agent proposes to put on its application's Board in one go
     * (`zerops_board_propose` with `tasks`): its tasks in order, each with a plan-local key, a
     * title, a brief and the keys of the plan's tasks it needs. The person may edit each title and
     * brief on its card; their client puts the whole plan, all or nothing, as them.
     */
    Schema.Struct({
      kind: Schema.Literal("board-plan"),
      tasks: Schema.Array(
        Schema.Struct({
          key: Schema.String,
          title: Schema.String,
          brief: Schema.String,
          needs: Schema.Array(Schema.String),
        }),
      ),
    }),
    Schema.Struct({ kind: Schema.Literal("plan"), planItemId: ItemId }),
  ],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown"), type: Schema.String }),
  toFallback: (_raw, type) => ({ kind: "unknown" as const, type }),
});
export type RequestAsk = typeof RequestAsk.Type;

/**
 * Asked of the person on a card. It outlives the turn that asked and holds no run, session or
 * update. Takes an ask's kind, as a request or a row's `on` names it.
 */
export const isCardAsk = (kind: string | undefined): boolean =>
  kind === "vault" ||
  kind === "secret" ||
  kind === "origin" ||
  kind === "mirror" ||
  kind === "github-send" ||
  kind === "start" ||
  kind === "board" ||
  kind === "board-plan";

/** `expired`: answered, but the driver could no longer take an answer (its callback was gone). */
const REQUEST_STATES = ["open", "answered", "declined", "dismissed", "lapsed", "expired"] as const;
/** A request's state as this build's rules know it. */
export const RequestState = Schema.Literals(REQUEST_STATES);
export type RequestState = typeof RequestState.Type;
/** A request's state as stored and sent: a newer build's state reads `unknown`. */
const StoredRequestState = forwardCompatibleLiterals(REQUEST_STATES);

const ValueEnding = Schema.Struct({
  how: forwardCompatibleLiterals(["given", "was-there", "left-empty", "recipe", "declined"]),
  notRestarted: Schema.optionalKey(Schema.String),
});

export const Request = Schema.Struct({
  id: RequestId,
  conversationId: ConversationId,
  runId: RunId,
  seq: Schema.Int,
  rev: Schema.Int,
  at: Millis,
  ask: RequestAsk,
  state: StoredRequestState,
  /** False once the session that owned the callback is gone. */
  answerable: Schema.Boolean,
  answer: Schema.optionalKey(
    Schema.Struct({
      by: Principal,
      at: Millis,
      summary: Schema.String,
      ended: Schema.optionalKey(ValueEnding),
      /** A question's answer as the person gave it, by question id. Never a vault value. */
      answers: Schema.optionalKey(ProviderUserInputAnswers),
      /** The pictures attached to each question's answer, by reference. */
      attachmentsByQuestionId: Schema.optionalKey(UserInputAttachments),
      /** Work proposed for the Board, put: HQ's id of the task, which its card follows. */
      taskId: Schema.optionalKey(Schema.String),
      /** A plan proposed for the Board, put: HQ's ids of its tasks, in the plan's order. */
      taskIds: Schema.optionalKey(Schema.Array(Schema.String)),
      /** A change sent to GitHub: its pull request's address, which its card links. */
      url: Schema.optionalKey(Schema.String),
    }),
  ),
  principal: Principal,
});
export type Request = typeof Request.Type;

// ── the conversation row ────────────────────────────────────────────────────────────────────

/** Who the conversation's agent is to people: the Mate, or a crewmate of it. */
export const AgentProfile = forwardCompatibleUnion({
  key: "kind",
  known: ["mate", "crewmate", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("mate") }),
    Schema.Struct({ kind: Schema.Literal("crewmate"), id: Schema.String, name: Schema.String }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type AgentProfile = typeof AgentProfile.Type;

/**
 * The agent a conversation belongs to: the provider instance and driver it runs on, the model it
 * runs, and its profile. A client decides what Send may do from it alone (whose sign-in, which
 * driver), never from a model name.
 */
export const ConversationAgent = Schema.Struct({
  instanceId: Schema.String,
  driver: Schema.String,
  model: Schema.NullOr(Schema.String),
  /** The model's options its sessions open with (a new conversation's effort, D10). */
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
  profile: AgentProfile,
});
export type ConversationAgent = typeof ConversationAgent.Type;

export const ConversationRowState = forwardCompatibleUnion({
  key: "kind",
  known: ["idle", "queued", "working", "waiting", "paused", "failed", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("idle") }),
    Schema.Struct({
      kind: Schema.Literal("queued"),
      since: Millis,
      /**
       * The Drafts the runs at work work on (`ConversationView.about`) while its run is admitted or
       * on its way, or waits for a session the background work still holds. Absent: none known.
       */
      about: Schema.optionalKey(RunAbout),
    }),
    Schema.Struct({
      kind: Schema.Literal("working"),
      since: Millis,
      /**
       * The run on's clock of how long it worked starts here: its admission, moved on by what it
       * waited on the person, so now less this is its worked time, as its card counts it. Absent
       * with `waitsOnHelpers`, and from an older server: `since` stands.
       */
      workedFrom: Schema.optionalKey(Millis),
      waitsOnHelpers: Schema.Boolean,
      /**
       * Its background work ended and the agent's own turn on it is due: the run reads as going on
       * until that turn opens, or until the engine stops expecting it.
       */
      turnDue: Schema.optionalKey(Schema.Literal(true)),
      /** What it waits on after its turn, by name (`waitsOnHelpers`); absent from an older server. */
      work: ForwardCompatibleOptional(BackgroundWork),
      /**
       * A person's Stop is in force: the run, and the work it started, are being ended. Absent
       * from an older server, which says nothing until they have.
       */
      stopping: Schema.optionalKey(Schema.Literal(true)),
      /**
       * The Drafts its runs at work work on (`Run.about` over the run on, each whose background
       * work runs or whose finished result is due, each a due wake goes on from). Absent: none
       * known, and from an older server.
       */
      about: Schema.optionalKey(RunAbout),
    }),
    Schema.Struct({
      kind: Schema.Literal("waiting"),
      /** What it waits on; one a later engine adds reads as `unknown`, never a refusal. */
      on: forwardCompatibleLiterals([
        "approval",
        "question",
        "vault",
        "origin",
        "mirror",
        "github-send",
        "start",
        "board",
        "plan",
      ]),
      words: Schema.NullOr(Schema.String),
      /**
       * The Drafts the runs at work work on (`ConversationView.about`) while it waits on the
       * person: a run waiting on an approval is still that run at work. Absent: none known.
       */
      about: Schema.optionalKey(RunAbout),
    }),
    Schema.Struct({
      kind: Schema.Literal("paused"),
      /**
       * The Drafts the runs at work work on (`ConversationView.about`) through the pause: an
       * earlier run's background work that goes on. What the runs waiting the pause out work on is
       * the row's `pause`, which a card's ask outranking this state keeps. Absent: none known.
       */
      about: Schema.optionalKey(RunAbout),
    }),
    Schema.Struct({ kind: Schema.Literal("failed"), errorLine: Schema.String }),
  ],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown") }),
  toFallback: () => ({ kind: "unknown" as const }),
});
export type ConversationRowState = typeof ConversationRowState.Type;

/** Another Mate a row names: its project, and its own name (HQ's, cut at its project's). */
export const MateRowRef = Schema.Struct({ projectId: Schema.String, mateName: Schema.String });
export type MateRowRef = typeof MateRowRef.Type;

/** The menu row, the face, HQ's relayed row. */
export const ConversationRow = Schema.Struct({
  stands: Schema.optionalKey(ConversationStands),
  conversationId: ConversationId,
  /** Null until the conversation is given its agent. */
  agent: Schema.NullOr(ConversationAgent),
  revision: Schema.Struct({ environmentId: Schema.String, epoch: Schema.Int, seq: Schema.Int }),
  state: ConversationRowState,
  activeRunId: Schema.NullOr(RunId),
  runStatus: Schema.optionalKey(ConversationRunStatus),
  latestRun: Schema.NullOr(
    Schema.Struct({
      id: RunId,
      end: Schema.NullOr(RunEnd),
      endedAt: Schema.NullOr(Millis),
      turnState: Schema.optionalKey(RunTurnState),
      /** Since when the engine marked this run as no longer answering: a mark, never an end. Absent while it answers, once it ended, and from an older server. */
      unresponsiveSince: Schema.optionalKey(Millis),
    }),
  ),
  /**
   * The latest ask's first line, whoever asked: the person's, or another Mate's message, its words
   * then read "<Mate>: …" (an answer "<Mate> answered: …"), a connected assistant's as "<assistant>:
   * …", or a task's title for its brief (`subjectTask`).
   */
  subject: Schema.NullOr(Schema.String),
  /** The Mate whose message the subject is, by its project and its own name; absent: the person's. */
  subjectFrom: Schema.optionalKey(MateRowRef),
  /**
   * The subject is a task's title: the latest ask is that task's brief (a Take from the Board, or a
   * task handed to an automated Mate), which nobody typed. Absent: the asker's own words, and from
   * an older server.
   */
  subjectTask: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The subject is HQ's notice to the Mate (a check that failed, a conflict), told in the
   * conversation as an ask nobody typed. Absent: the asker's own words, and from an older server.
   */
  subjectNotice: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The subject is a connected assistant's ask, its words then read "<assistant>: …": its person
   * asked through it, not here. Absent: anyone else's words, and from an older server.
   */
  subjectAssistant: Schema.optionalKey(Schema.Literal(true)),
  snippet: Schema.NullOr(Schema.String),
  at: Millis,
  askedAt: Schema.NullOr(Millis),
  /**
   * The Mates whose answer to a message this conversation sent has not come yet, oldest first,
   * each since it was sent: they answer, the person has nothing to do. Shown for at most
   * `MATE_ANSWER_WAIT_MS`. Absent: none.
   */
  awaits: Schema.optionalKey(Schema.Array(Schema.Struct({ ...MateRowRef.fields, since: Millis }))),
  /**
   * The Board tasks a person took into this conversation (each brief's `taskId`), in the order of
   * their latest Take. Absent when the conversation carries none.
   */
  takenTasks: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * While a usage limit pauses the conversation, whatever its state says first (a card's ask or a
   * helper's question outranks the pause): the Drafts the runs waiting it out are known to work on,
   * each its usage wake will resume (never in an archived conversation or a crewmate's chat, nor
   * once a person message sent since runs instead) and each message queued meanwhile, and when the
   * limit resets (`null`: not known). On every row while the pause holds; absent: no pause.
   */
  pause: Schema.optionalKey(Schema.Struct({ about: RunAbout, resetsAt: Schema.NullOr(Millis) })),
  /** How freely its agent works, once a person set it; absent: the workspace's mode. */
  runtimeMode: Schema.optionalKey(forwardCompatibleLiterals(RuntimeMode.literals)),
  /** The pool leases still bound to this conversation. Absence means there are none. */
  leases: Schema.optionalKey(Schema.Array(ThreadLease)),
  /**
   * The person archived it (Archive and start fresh, the archive's own menu): the menu reads it
   * archived though nobody holds it. Absent while it is not, and from an older server.
   */
  archived: Schema.optionalKey(Schema.Literal(true)),
  /**
   * What its run is on this moment: the call it makes; between two, thinking on a crewmate's row and
   * absent on any other. Absent while no run is on, and from an older server.
   */
  liveStep: ForwardCompatibleOptional(ThreadLiveStep),
});
export type ConversationRow = typeof ConversationRow.Type;

// ── sessions, effects, wakes ────────────────────────────────────────────────────────────────

/**
 * Why a session closed: a model switch rotated it; it exited; the server restarted; it was closed
 * (a newer session replaced it); the person signed out; a second Stop; a usage limit parked its
 * turn; it sat idle; a setting only a new session runs with (a model option, the runtime mode); the
 * next turn is admitted on another person's login than it was started on.
 */
export const SESSION_CLOSE_REASONS = [
  "model",
  "exited",
  "restart",
  "closed",
  "signed-out",
  "stop",
  "usage-limit",
  "idle",
  "settings",
  "tools",
  "login",
] as const;
export const SessionCloseReason = forwardCompatibleLiterals(SESSION_CLOSE_REASONS);
export type SessionCloseReason = typeof SessionCloseReason.Type;

export const SessionCapabilities = Schema.Struct({
  /** The driver really injects a message into a running turn. */
  steer: Schema.Boolean,
  /** Its steer carries the person's pictures and files as well. Absent: words only. */
  steerAttachments: Schema.optionalKey(Schema.Boolean),
  /** The agent opens a turn of its own when its background work ends (Claude). Absent: never. */
  selfTurns: Schema.optionalKey(Schema.Boolean),
  /**
   * The driver reports when the agent's model takes a steered message, and its Stop cancels the
   * ones not taken (Claude): a steer not taken at a Stop was never read. Absent: unknown.
   */
  steerTaken: Schema.optionalKey(Schema.Boolean),
  /**
   * The driver's own Stop closes the session, and every helper and shell in it (Claude). Absent:
   * its Stop ends the turn alone, and the engine closes the session to stop what the turn started.
   */
  stopClosesSession: Schema.optionalKey(Schema.Boolean),
  /** The driver can stop one piece of its background work alone. Absent: only all of it. */
  stopsWork: Schema.optionalKey(Schema.Boolean),
  /**
   * The model options the session takes on its next send (`all`: every option goes per turn); a
   * change of any other needs a new session. Absent: none.
   */
  inSessionOptions: Schema.optionalKey(
    Schema.Union([Schema.Literal("all"), Schema.Array(Schema.String)]),
  ),
});
export type SessionCapabilities = typeof SessionCapabilities.Type;

/**
 * What an effect came to: done, failed for good, cut by a restart before it finished, or timed
 * out waiting on the provider.
 */
export const EffectOutcome = forwardCompatibleUnion({
  key: "kind",
  known: ["ok", "failed", "cut", "timed-out", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("ok"), value: Schema.optionalKey(Schema.Unknown) }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      reason: Schema.String,
      /** The other side refused for good: an answer it can no longer take, a run it won't admit. */
      refused: Schema.optionalKey(Schema.Boolean),
      /** Admission's refusal of a login, by id. */
      admission: Schema.optionalKey(RunAdmissionRefusal),
      forNow: Schema.optionalKey(Schema.Boolean),
      /**
       * A send's word on its message: `true` it never reached the agent (safe to send again on a
       * new session), `false` it did, `"unknown"` nobody can tell.
       */
      undelivered: Schema.optionalKey(Schema.Union([Schema.Boolean, Schema.Literal("unknown")])),
      /** A session's open that resumed the agent's own thread: the agent may no longer hold it. */
      resumed: Schema.optionalKey(Schema.Boolean),
    }),
    Schema.Struct({ kind: Schema.Literal("cut"), reason: Schema.String }),
    /**
     * The provider call gave no answer within its bound: the engine stopped waiting. An effect's
     * outcome only — a run still ends on evidence, never because a call timed out.
     */
    Schema.Struct({ kind: Schema.Literal("timed-out"), after: Millis }),
  ],
  fallback: unknownKind,
  toFallback: toUnknownKind,
});
export type EffectOutcome = typeof EffectOutcome.Type;

// ── events ──────────────────────────────────────────────────────────────────────────────────

/** The schema version every event this build writes carries. */
export const ENGINE_EVENT_VERSION = 1;

const eventHeader = {
  v: Schema.Int,
  conversationId: ConversationId,
  /** Gapless per conversation. */
  seq: Schema.Int,
  at: Millis,
  commandId: CommandId,
};

const event = <const Tag extends string, const Fields extends Schema.Struct.Fields>(
  tag: Tag,
  fields: Fields,
) => Schema.TaggedStruct(tag, { ...eventHeader, ...fields });

/**
 * The language the person's app runs in, as a BCP 47 tag (`cs`, `en-US`): sent with each of their
 * messages so the agent resolves words that fit two languages to theirs.
 */
export const PersonLocale = Schema.String.check(
  Schema.isMaxLength(35),
  Schema.isPattern(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/),
);
export type PersonLocale = typeof PersonLocale.Type;

export const RunQueued = event("RunQueued", {
  runId: RunId,
  ordinal: Schema.Int,
  trigger: RunTrigger,
  joins: Schema.NullOr(RunId),
  principal: Principal,
  /** The Zerops user id of the person who asked for this work.
   * If absent, the asker is unknown and the work counts as nobody's. */
  askedBy: Schema.optionalKey(Schema.String),
  maintenance: Schema.Boolean,
  /** What the run sends the agent when admitted. */
  text: Schema.String,
  /** The files it sends with a card, whose item holds none; absent: none, or its message's own. */
  attachments: Schema.optionalKey(Schema.Array(PersonAttachment)),
  /** The turn's interaction mode (`plan`: the agent plans, changes nothing); absent: default. */
  interactionMode: Schema.optionalKey(ProviderInteractionMode),
  /** The language of the person's app when they sent it (`PersonLocale`); absent: not a person's. */
  locale: Schema.optionalKey(PersonLocale),
  /**
   * It joins `joins` only as the latest run that ran: the agent's own turn with no steer of that
   * run's and no finished result of it to take up. It works on none of that run's Drafts
   * (`RunAbout`). Absent: it goes on with what it joins.
   */
  joinsLatest: Schema.optionalKey(Schema.Literal(true)),
  /** The Draft the wake that queued it names (`WakeArmed.about`); absent: none. */
  about: Schema.optionalKey(RunDraft),
});
export const RunAdmitted = event("RunAdmitted", { runId: RunId });
export const RunSending = event("RunSending", {
  runId: RunId,
  sessionId: SessionId,
  effectId: EffectId,
});
export const RunStarted = event("RunStarted", {
  runId: RunId,
  providerTurnId: Schema.NullOr(Schema.String),
  /** The turn the run lives in: its own handle, or the agent's turn its message joined. */
  turn: Schema.NullOr(TurnHandle),
  /** The agent opened the turn itself: it takes up one finished result still due. */
  own: Schema.optionalKey(Schema.Literal(true)),
  /** Finished background work woke the turn that the message joined. */
  fromWork: Schema.optionalKey(Schema.Literal(true)),
});
/**
 * A turn opened while a run's message was on its way to the agent (Claude and Antigravity end the
 * agent's own turn as the message lands and run the message in a turn of its own), filed under a
 * run beside that run's own turn: the steered run for the turn a steer opened, the run whose
 * finished work the agent's own turn takes up, else the run on its way. Its items are that run's;
 * its end is not.
 */
export const TurnFiled = event("TurnFiled", {
  runId: RunId,
  turn: TurnHandle,
  /** The driver's own id for the turn, which the agent's tools name it by. */
  providerTurnId: Schema.NullOr(Schema.String),
  /** The agent opened it itself: it took up one finished result. */
  own: Schema.Boolean,
  /** Finished background work woke this turn. */
  fromWork: Schema.optionalKey(Schema.Literal(true)),
});
export const TaskTakeHeld = event("TaskTakeHeld", {
  taskId: Schema.String,
  runId: RunId,
  fromHq: Schema.Boolean,
  /** The brief's take number, as HQ sent it. */
  take: Schema.optionalKey(TakeNumber),
});
export const TaskTakeReleased = event("TaskTakeReleased", {
  taskId: Schema.String,
  runId: RunId,
});
export const RunWaiting = event("RunWaiting", { runId: RunId, requestId: RequestId });
export const RunResumed = event("RunResumed", { runId: RunId });
export const RunStopAsked = event("RunStopAsked", {
  runId: RunId,
  by: Principal,
  effectId: Schema.NullOr(EffectId),
  /**
   * In a crewmate's conversation: whether its crew asked, which keeps what was unread and says it
   * again, or a person did on the turn itself. Absent there: written before the mark, the crew's.
   */
  crew: Schema.optionalKey(Schema.Boolean),
});
/**
 * What a run's end says beyond its kind: it outgrew its context, the provider broke it off, it
 * was refused (admission's sentence in `refusal`), or its session did not open resuming the
 * agent's own thread.
 */
export const RunEndDetail = forwardCompatibleLiterals([
  "overflow",
  "provider-error",
  "refused",
  "resume-failed",
]);
export type RunEndDetail = typeof RunEndDetail.Type;

/**
 * What becomes of the messages a crewmate's run leaves, the engine's own answer: the crew does as it
 * says and works none of it out. `read`: its agent had the run's own message. `takes`: what the crew
 * sends again of the unread ones, their `words` and what rode `along` with them, only what rode
 * along (the words are their author's), or nothing.
 */
export const RunEndCrew = Schema.Struct({
  read: Schema.Boolean,
  takes: forwardCompatibleLiterals(["words", "along", "nothing"]),
});
export type RunEndCrew = typeof RunEndCrew.Type;

export const RunEnded = event("RunEnded", {
  /** Stop ended a prompt before its thread showed a saved exchange. */
  recoverFirst: Schema.optionalKey(Schema.Literal(true)),
  /** A usage refusal names the credential used for that attempt when the driver identified it. */
  credentialFingerprint: Schema.optionalKey(Schema.String),
  runId: RunId,
  end: RunEnd,
  source: RunEndSource,
  /** What the run cost, as its driver reported it; absent when it reported none. */
  costUsd: Schema.optionalKey(Schema.Number),
  /**
   * The session's last context reading when the run ended, including its reported windows;
   * null when a compaction of unknown size left no reading.
   */
  context: Schema.optionalKey(Schema.NullOr(ThreadTokenUsageSnapshot)),
  detail: Schema.optionalKey(RunEndDetail),
  /** The refusal's own words, for a run that was refused. */
  refusal: Schema.optionalKey(Schema.String),
  /** On a crewmate's run only. */
  crew: Schema.optionalKey(RunEndCrew),
});
export const RunNotContinued = event("RunNotContinued", { runId: RunId, reason: Schema.String });
/**
 * A run goes back to the head of the queue, its message waiting as when it was sent, to be admitted
 * and sent anew: a restart cut it before the agent gave a sign of having read the message, its
 * session could not take it, or the agent opened a turn of its own while the run was prepared.
 */
export const RunRequeued = event("RunRequeued", {
  runId: RunId,
  reason: Schema.String,
  /**
   * What cut a send that may have reached the agent: each later send of the message says it is
   * sent again after it.
   */
  resentAfter: Schema.optionalKey(Schema.String),
});
/**
 * The agent worked in the engine's own compaction (Claude took a message steered too late into the
 * turn before, or a background job's notice, into the `/compact` turn): the run is a turn of the
 * Mate's from here, never maintenance.
 */
export const RunTakenUp = event("RunTakenUp", { runId: RunId });
/**
 * A call of the run's own names the Draft it works on: it took the working copy of the open Draft's
 * branch (zcp's `zerops_lease`, a copy it held already included), or handed the Draft over.
 */
export const RunNamedDraft = event("RunNamedDraft", { runId: RunId, draft: RunDraft });
/** What became of a design's file from before the first change of it to after the last. */
export const DrewHow = Schema.Literals(["added", "changed", "removed"]);
export type DrewHow = typeof DrewHow.Type;
/** What two changes of a file in a row come to; null: made and taken away again, which is nothing. */
export const drewThen = (first: DrewHow, then: DrewHow): DrewHow | null =>
  first === "added"
    ? then === "removed"
      ? null
      : "added"
    : then === "removed"
      ? "removed"
      : "changed";

/**
 * A file of one of the Mate's designs its own agent changed while the run worked, as the designs'
 * service told it apart from a person's write and a save taken in from git: a command's or a
 * subagent's write too, which no call names. Told of a file once a run, and again when what became
 * of it in the run is no longer so.
 */
export const RunDrew = event("RunDrew", {
  runId: RunId,
  /** The design's folder name (`coffee-subscription`). */
  design: Schema.String,
  /** The file in it (`home.v2.html`, `parts/button.html`). */
  file: Schema.String,
  /**
   * From before the run's first change of it to after its last so far; null: it was made in the run
   * and is gone again. Absent: told before the server knew.
   */
  how: Schema.optionalKey(Schema.NullOr(DrewHow)),
});
/**
 * A file of the Mate's designs that a run's helper drew after that run had ended (Claude's in the
 * background). No turn of the agent's drew it, so it is shown (`RunDrew`) in the run that started
 * the helper until a turn tells of that helper (`HelpersTold`).
 */
export const HelperDrew = event("HelperDrew", {
  /** The run whose turn started the helper. */
  runId: RunId,
  /** The helper, by its work's key; null where no call names the file. */
  helper: Schema.NullOr(Schema.String),
  design: Schema.String,
  file: Schema.String,
  /** From before that run's first change of it to after this one, whoever made them (`RunDrew.how`). */
  how: Schema.NullOr(DrewHow),
});
/**
 * A turn of the agent's took in the results of helpers that finished after the run that started
 * them ended, by their keys: its reply tells of them. Told again of a later turn over the same.
 */
export const HelpersTold = event("HelpersTold", {
  runId: RunId,
  helpers: Schema.Array(Schema.String),
});
export const RunUnresponsive = event("RunUnresponsive", { runId: RunId, silentSince: Millis });
export const RunResponsive = event("RunResponsive", { runId: RunId });
export const ItemOpened = event("ItemOpened", {
  primary: Schema.optionalKey(Schema.Boolean),
  runId: Schema.NullOr(RunId),
  itemId: ItemId,
  /** The driver's own key for the item, to match its later signals. */
  key: Schema.NullOr(Schema.String),
  by: ItemActor,
  body: ItemBody,
});
export const ItemUpdated = event("ItemUpdated", {
  primary: Schema.optionalKey(Schema.Boolean),
  runId: Schema.NullOr(RunId),
  itemId: ItemId,
  body: ItemBody,
});
export const ItemClosed = event("ItemClosed", {
  primary: Schema.optionalKey(Schema.Boolean),
  runId: Schema.NullOr(RunId),
  itemId: ItemId,
  body: ItemBody,
});
export const RequestOpened = event("RequestOpened", {
  runId: RunId,
  requestId: RequestId,
  key: Schema.String,
  ask: RequestAsk,
  answerable: Schema.Boolean,
  principal: Principal,
  /**
   * Asked by work that runs on past its turn (a helper), or by the agent's own turn filed beside
   * another run's: it outlives the run it is recorded under, and the person answers it while its
   * session lives.
   */
  byHelper: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The turn whose own call waits on the answer (never a helper's): it is parked until the person
   * answers, and a message sent meanwhile runs in it or waits behind it.
   */
  parks: Schema.optionalKey(TurnHandle),
});
const VaultRestartFailed = event("VaultRestartFailed", {
  requestId: RequestId,
  notRestarted: Schema.optionalKey(Schema.String),
});

export const RequestAnswered = event("RequestAnswered", {
  runId: RunId,
  requestId: RequestId,
  by: Principal,
  summary: Schema.String,
  ended: Schema.optionalKey(ValueEnding),
  /** The respond call that takes the answer; absent when a message carries it (`bySend`). */
  effectId: Schema.optionalKey(EffectId),
  /**
   * The run whose person's message carries the answer, for a question asked by message: the
   * request is answered once that message reaches the agent, and opens again if it never does.
   */
  bySend: Schema.optionalKey(RunId),
  /**
   * A question's answer, by question id, and the pictures attached to each: what the record shows,
   * whether the person answered on its card or by message.
   */
  answers: Schema.optionalKey(ProviderUserInputAnswers),
  attachmentsByQuestionId: Schema.optionalKey(UserInputAttachments),
  /** Said on a voice call: the voice wrote the words it carries. */
  call: Schema.optionalKey(Schema.Literal(true)),
  /** Work proposed for the Board, put: HQ's id of the task the person's client put there. */
  taskId: Schema.optionalKey(Schema.String),
  /** A plan proposed for the Board, put: HQ's ids of its tasks, in the plan's order. */
  taskIds: Schema.optionalKey(Schema.Array(Schema.String)),
  /** A change sent to GitHub: its pull request's address. */
  url: Schema.optionalKey(Schema.String),
});
/** An answer the provider failed to take: the request is open again for the person. */
export const RequestReopened = event("RequestReopened", {
  runId: RunId,
  requestId: RequestId,
  key: Schema.String,
  principal: Principal,
  reason: Schema.String,
  /** Answers given so far, none taken. */
  answers: Schema.Int,
});
export const RequestClosed = event("RequestClosed", {
  runId: RunId,
  requestId: RequestId,
  state: StoredRequestState,
});
export const SessionOpened = event("SessionOpened", {
  sessionId: SessionId,
  driver: Schema.String,
  /** The model the engine asked for: a session fits by it, never by the driver's spelling. */
  requestedModel: Schema.NullOr(Schema.String),
  /** The model the driver reports, as it spells it. */
  model: Schema.NullOr(Schema.String),
  nativeRef: Schema.NullOr(Schema.String),
  capabilities: SessionCapabilities,
  rotatedFrom: Schema.NullOr(SessionId),
  /** The provider instance the engine opened it on: a session fits only its own instance. */
  instanceId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The model options it opened with. */
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
  /** The runtime mode it opened with: a session fits only the conversation's. */
  runtimeMode: Schema.optionalKey(RuntimeMode),
  /** Whose login its agent was started on (`RunAdmission`); absent where nothing says. */
  login: Schema.optionalKey(Schema.String),
  /**
   * What goes before the next message the agent is sent (`BriefGiven`): the brief read from the
   * record as it opened, when another agent took the conversation over (`AgentAssigned.brief`),
   * and a fresh session's seed on an agent whose session start does not tell it. Empty: the
   * record held nothing to tell.
   */
  brief: Schema.optionalKey(Schema.String),
});
/** The brief reached the new agent with this run's message: it is not sent again. */
export const BriefGiven = event("BriefGiven", { runId: RunId });
/** The engine asked the session to close; nothing goes into it until it has. */
export const SessionClosing = event("SessionClosing", {
  sessionId: SessionId,
  reason: SessionCloseReason,
  effectId: EffectId,
});
export const SessionClosed = event("SessionClosed", {
  sessionId: SessionId,
  reason: SessionCloseReason,
});
/**
 * The tools the session's agent was started with were replaced under it (a zcp commit: the CLI and
 * its `zcp serve` keep the old ones for their life). The session closes once it is at rest and the
 * next one resumes it with the new tools; never under a running turn.
 */
export const SessionToolsReplaced = event("SessionToolsReplaced", { sessionId: SessionId });
/** Why a conversation's session is rotated between turns (`zeropsCrewStates.ts` says each). */
export const RotateSessionReason = forwardCompatibleLiterals(CREW_SESSION_REASONS);
export type RotateSessionReason = typeof RotateSessionReason.Type;

/**
 * The conversation's session is rotated between turns: the open one closes before the next run
 * (never under a running turn), and the next one opens fresh on a thread of its own (`fresh`) or
 * resumes, told `seed` as it starts. The boundary is recorded as a marker and the seed as a
 * `context` item.
 */
export const SessionRotated = event("SessionRotated", {
  reason: RotateSessionReason,
  fresh: Schema.Boolean,
  seed: Schema.NullOr(Schema.String),
});
/** A usage limit whose reset nobody knew stops holding the queue (the person wrote again). */
export const UsagePauseLifted = event("UsagePauseLifted", { reason: Schema.String });
/**
 * The Mate's crew this conversation set up is starting (`crew`): what the person writes waits in
 * the queue until the crew's copies are ready or failed (`null`), so the next run sees the crew
 * as it stands.
 */
export const QueueHeld = event("QueueHeld", { by: Schema.NullOr(Schema.Literal("crew")) });
/**
 * Every result of the Mate's finished background work has reached its agent: the agent's own word
 * that it is between turns with nothing waiting for it (Claude's idle), however many it took in
 * one turn. Nothing is due a turn of its own any more.
 */
export const ReportsTaken = event("ReportsTaken", { reason: Schema.String });
/**
 * The Mate's own background work finished while no turn of its agent was open: the agent hands its
 * result over in a turn of its own, which joins `runId`, the run whose turn started the work. Work
 * that finished while a turn was open is folded into that turn and is due no turn of its own.
 */
export const ReportDue = event("ReportDue", { runId: RunId });
/**
 * The conversation is given the agent it belongs to (and runs that agent's model). `keepsThread`:
 * an instance of the same driver whose sessions resume the old one's, so its thread carries over.
 * `brief`: another agent takes a started conversation over: its first session reads the record
 * into a brief as it opens (`SessionOpened.brief`).
 */
export const AgentAssigned = event("AgentAssigned", {
  agent: ConversationAgent,
  by: Principal,
  keepsThread: Schema.optionalKey(Schema.Boolean),
  brief: Schema.optionalKey(Schema.Boolean),
});
/** The conversation's next model and, when given, its options (absent: the options it had). */
export const ModelSwitched = event("ModelSwitched", {
  model: Schema.String,
  by: Principal,
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
});
/** How freely the agent works from its next session on (a live session reopens between runs). */
export const RuntimeModeSet = event("RuntimeModeSet", { runtimeMode: RuntimeMode, by: Principal });
export const ConversationArchived = event("ConversationArchived", { by: Principal });
export const ConversationUnarchived = event("ConversationUnarchived", { by: Principal });
/**
 * The answer to a message this conversation sent another Mate (`MateMessage`, by HQ's id) was
 * settled where this conversation did not see it open (another conversation, declined): it waits
 * on it no more.
 */
export const MateAnswerHeard = event("MateAnswerHeard", { messageId: Schema.String });
/**
 * A pool container the conversation's agent leased (zcp's `zerops_lease`), bound to it with the
 * task whose run acquired it (`taskId`; absent: no taken task's run did): a change opened on its
 * branch is that task's. Bound leases drive the person's views of its work; its sessions stay
 * where they open.
 */
export const LeaseBound = event("LeaseBound", {
  lease: ThreadLease,
  taskId: Schema.optionalKey(Schema.String),
});
/** One of the conversation's leases ended: released, lost, or no longer held. */
export const LeaseUnbound = event("LeaseUnbound", { alias: LeaseAlias });
/** The holding an archive asked zcp to release, with its branch as it was at the time. */
export const LeaseReleaseTarget = Schema.Struct({
  alias: LeaseAlias,
  acquiredAt: Schema.optionalKey(TrimmedNonEmptyString),
  branch: Schema.NullOr(TrimmedNonEmptyString),
});
export type LeaseReleaseTarget = typeof LeaseReleaseTarget.Type;

/** zcp's release answer, or a withdrawal if the conversation was restored before it started. */
export const LeaseReleaseResult = Schema.Union([
  Schema.Struct({
    outcome: Schema.Literal("released"),
    leases: Schema.Array(Schema.Struct({ lease: Schema.String, outcome: Schema.String })),
  }),
  Schema.Struct({
    outcome: Schema.Literal("refused"),
    leases: Schema.Array(
      Schema.Struct({
        lease: Schema.String,
        unsaved: Schema.optionalKey(
          Schema.Struct({
            files: Schema.Array(Schema.String),
            commits: Schema.Array(Schema.String),
          }),
        ),
        inUse: Schema.optionalKey(Schema.Struct({ sessions: Schema.Number })),
      }),
    ),
  }),
  Schema.Struct({
    outcome: Schema.Literal("failed"),
    reason: Schema.String,
    /** A branch release recorded before archive used exact holdings can have a partial result. */
    released: Schema.optionalKey(
      Schema.Array(Schema.Struct({ lease: Schema.String, outcome: Schema.String })),
    ),
  }),
  Schema.Struct({ outcome: Schema.Literal("withdrawn") }),
]);
export type LeaseReleaseResult = typeof LeaseReleaseResult.Type;
/** The receipt of the release an archive asked for. A lease kept stays bound. */
export const LeaseReleaseSettled = event("LeaseReleaseSettled", {
  ...LeaseReleaseTarget.fields,
  result: LeaseReleaseResult,
});
export const EffectRequested = event("EffectRequested", {
  effectId: EffectId,
  kind: Schema.String,
  runId: Schema.NullOr(RunId),
  leaseRelease: Schema.optionalKey(LeaseReleaseTarget),
  /**
   * The wake armed once the effect's outcome is in, not before: the agent hears an answer only
   * after what the answer tells another side was told (an origin kept in Mate, zcp's tell).
   */
  wakes: Schema.optionalKey(
    Schema.Struct({
      wakeId: WakeId,
      kind: Schema.String,
      principal: Principal,
      joins: Schema.NullOr(RunId),
      text: Schema.String,
      /** What the agent also hears when the tell was not taken; absent, the tell's own words. */
      missed: Schema.optionalKey(Schema.String),
    }),
  ),
});
export const EffectOutcomeRecorded = event("EffectOutcomeRecorded", {
  effectId: EffectId,
  kind: Schema.String,
  outcome: EffectOutcome,
});
export const WakeArmed = event("WakeArmed", {
  /** The runs whose lost work the note covers, including any unknown run. */
  lostRuns: Schema.optionalKey(Schema.Array(Schema.NullOr(RunId))),
  wakeId: WakeId,
  kind: Schema.String,
  dueAt: Millis,
  cron: Schema.NullOr(Schema.String),
  principal: Principal,
  joins: Schema.NullOr(RunId),
  text: Schema.NullOr(Schema.String),
  /**
   * The Draft the run it starts works on, which its arming knew (a merged Draft's wake: that
   * Draft); absent: none, or what the run it `joins` works on.
   */
  about: Schema.optionalKey(RunDraft),
});
export const WakeFired = event("WakeFired", { wakeId: WakeId, dueAt: Millis });
export const WakeCancelled = event("WakeCancelled", { wakeId: WakeId, reason: Schema.String });

// ── imported history ────────────────────────────────────────────────────────────────────────

/**
 * One V1 thread of a chain: a crewmate's stint. `reason` is why it opened, as a crewmate's
 * session reason (`null` for the first); `words` are V1's own words for it.
 */
export const HistoryStint = Schema.Struct({
  threadId: Schema.String,
  reason: Schema.NullOr(Schema.String),
  words: Schema.NullOr(Schema.String),
});
export type HistoryStint = typeof HistoryStint.Type;

/**
 * Where a conversation's earlier record comes from: the V1 thread it continues, or, for a
 * crewmate, the chain of its stints oldest first (`threadId` is then the first of them).
 */
export const HistorySource = Schema.Struct({
  kind: Schema.Literal("v1"),
  threadId: Schema.String,
  chain: Schema.optionalKey(Schema.Array(HistoryStint)),
});
export type HistorySource = typeof HistorySource.Type;

/**
 * A conversation starts copying its earlier record in, once: its first `runs` ordinals are the
 * imported turns', and no run is admitted until the import ends.
 */
export const HistoryImportStarted = event("HistoryImportStarted", {
  source: HistorySource,
  runs: Schema.Int,
});
/** A turn of the earlier record, as it ended. `happenedAt` is when it was asked, there. */
export const RunImported = event("RunImported", {
  runId: RunId,
  ordinal: Schema.Int,
  trigger: RunTrigger,
  principal: Principal,
  end: RunEnd,
  source: RunEndSource,
  happenedAt: Millis,
  startedAt: Schema.NullOr(Millis),
  endedAt: Schema.NullOr(Millis),
});
/** An item of the earlier record, closed as it was left. `happenedAt` is when it was made. */
export const ItemImported = event("ItemImported", {
  runId: Schema.NullOr(RunId),
  itemId: ItemId,
  by: ItemActor,
  body: ItemBody,
  happenedAt: Millis,
});
/** A request of the earlier record, in its final state: never answerable here. */
export const RequestImported = event("RequestImported", {
  runId: RunId,
  requestId: RequestId,
  ask: RequestAsk,
  state: StoredRequestState,
  answer: Schema.optionalKey(Schema.Struct({ by: Principal, at: Millis, summary: Schema.String })),
  principal: Principal,
  happenedAt: Millis,
});
/** How far the import has come: the next record of its plan. */
export const HistoryBatchImported = event("HistoryBatchImported", { cursor: Schema.Int });
/** The import is over: every record copied, or the rest could not be read (`failed`). */
export const HistoryImportEnded = event("HistoryImportEnded", {
  outcome: Schema.Literals(["complete", "failed"]),
  reason: Schema.optionalKey(Schema.String),
});

/** An event from a newer engine: its order and run hold, its body is not read. */
export const UnknownEngineEvent = Schema.TaggedStruct("Unknown", {
  ...eventHeader,
  type: Schema.String,
  runId: Schema.optionalKey(RunId),
});

const knownEvents = [
  RunQueued,
  RunAdmitted,
  RunSending,
  RunStarted,
  TurnFiled,
  TaskTakeHeld,
  TaskTakeReleased,
  RunWaiting,
  RunResumed,
  RunStopAsked,
  RunEnded,
  RunNotContinued,
  RunRequeued,
  RunTakenUp,
  RunNamedDraft,
  RunDrew,
  HelperDrew,
  HelpersTold,
  RunUnresponsive,
  RunResponsive,
  ItemOpened,
  ItemUpdated,
  ItemClosed,
  RequestOpened,
  RequestAnswered,
  VaultRestartFailed,
  RequestReopened,
  RequestClosed,
  SessionOpened,
  BriefGiven,
  SessionClosing,
  SessionClosed,
  SessionToolsReplaced,
  SessionRotated,
  UsagePauseLifted,
  QueueHeld,
  ReportsTaken,
  ReportDue,
  AgentAssigned,
  ModelSwitched,
  RuntimeModeSet,
  ConversationArchived,
  ConversationUnarchived,
  MateAnswerHeard,
  LeaseBound,
  LeaseUnbound,
  LeaseReleaseSettled,
  EffectRequested,
  EffectOutcomeRecorded,
  WakeArmed,
  WakeFired,
  WakeCancelled,
  HistoryImportStarted,
  RunImported,
  ItemImported,
  RequestImported,
  HistoryBatchImported,
  HistoryImportEnded,
] as const;

/** Every event this build knows: what `decide` emits and `evolve` folds. */
export const KnownEngineEvent = Schema.Union(knownEvents);
export type KnownEngineEvent = typeof KnownEngineEvent.Type;

/** A stored event: known tags decode strictly, a newer engine's tag decodes as `Unknown`. */
export const EngineEvent = forwardCompatibleUnion({
  key: "_tag",
  known: [...knownEvents.map((schema) => schema.fields._tag.schema.literal), "Unknown"],
  members: knownEvents,
  fallback: UnknownEngineEvent,
  toFallback: (raw, type) => ({
    _tag: "Unknown" as const,
    v: raw.v as number,
    conversationId: raw.conversationId as string,
    seq: raw.seq as number,
    at: raw.at as number,
    commandId: raw.commandId as string,
    type,
    ...(typeof raw.runId === "string" ? { runId: raw.runId } : {}),
  }),
});
export type EngineEvent = typeof EngineEvent.Type;

// ── internal commands ───────────────────────────────────────────────────────────────────────

/**
 * The crew's command to a crewmate's conversation: close its session between turns and open the
 * next one. `fresh` opens it without resuming (a `budget` rotation resumes); `seed` is the state
 * packet, recorded as a `context` item at the boundary and given to the agent as its session
 * starts. Its own schema, since a `crew.deliver` effect stores it.
 */
export const RotateSession = Schema.TaggedStruct("RotateSession", {
  reason: RotateSessionReason,
  fresh: Schema.Boolean,
  seed: Schema.NullOr(Schema.String),
});
export type RotateSession = typeof RotateSession.Type;

// ── command results ─────────────────────────────────────────────────────────────────────────

const rejectionReasons = [
  "archived",
  "empty-message",
  "other-words",
  "never-arrived",
  "unknown-run",
  "run-ended",
  "run-not-running",
  "stop-already-asked",
  "unknown-request",
  "not-answerable",
  /** A request its agent waits on: only an answer or a Stop ends it. */
  "not-dismissible",
  "steer-unsupported",
  /** A picture the call carries could not be claimed: the detail says why, in V1's words. */
  "attachment-refused",
  "stale-session",
  "unknown-effect",
  "wake-not-armed",
  "invalid-wake",
  "invalid-signal",
  "invalid-principal",
  /** The id names another owner (the crew), which takes no conversation's command. */
  "not-a-conversation",
  /** The agent's background work lives in the session a change would replace. */
  "background-work",
  /** A run is at work: archiving waits for a Stop to end it. */
  "working",
  "task-brief-unavailable",
  /** A press that goes on with a run that broke off, made after a run already went on with it. */
  "run-continued",
  /** A press that goes on with a run that did not break off, or that newer work came after. */
  "nothing-to-continue",
  /** Another person's message: only its author takes it back. */
  "not-yours",
  "unknown",
] as const;
const knownRejectionReasons = new Set<string>(rejectionReasons);
const RejectionReasonLiterals = Schema.Literals(rejectionReasons);

/** Why a command was refused; a reason from a newer engine decodes as `"unknown"`. */
export const RejectionReason = Schema.Unknown.pipe(
  Schema.decodeTo(
    RejectionReasonLiterals,
    SchemaTransformation.transform<typeof RejectionReasonLiterals.Encoded, unknown>({
      decode: (raw) =>
        typeof raw === "string" && !knownRejectionReasons.has(raw)
          ? "unknown"
          : (raw as typeof RejectionReasonLiterals.Encoded),
      encode: (value) => value,
    }),
  ),
);
export type RejectionReason = typeof RejectionReason.Type;

export const Rejection = Schema.Struct({
  reason: RejectionReason,
  detail: Schema.optionalKey(Schema.String),
});
export type Rejection = typeof Rejection.Type;

export const CommandResult = Schema.Union([
  Schema.TaggedStruct("Accepted", {
    /** The conversation's head sequence after the step. */
    seq: Schema.Int,
    runId: Schema.optionalKey(RunId),
    itemId: Schema.optionalKey(ItemId),
    requestId: Schema.optionalKey(RequestId),
    wakeId: Schema.optionalKey(WakeId),
  }),
  Schema.TaggedStruct("Rejected", { rejection: Rejection }),
]);
export type CommandResult = typeof CommandResult.Type;
