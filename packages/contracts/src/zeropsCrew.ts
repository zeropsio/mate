/**
 * Crew mode — the wire between the crew engine and its clients (ARCHITECTURE
 * §6 *RPC shape*, PRD §8).
 *
 * `subscribeZeropsCrew` streams one whole {@link CrewSnapshot} per change; the
 * snapshot is read from the crew tables only, never over ssh, so every field
 * here is something the engine already recorded. Presses travel as one
 * {@link CrewCommand} through `zerops.crew.command`; the crew home's files
 * travel as {@link CrewFiles} through `zerops.crew.files.get`/`put`.
 *
 * Clients render crew facts through `@t3tools/client-runtime/zerops/crew/phrases`.
 * An Accept hold includes a safe line for a client that does not know its reason.
 * The closed vocabularies live in `zeropsCrewStates.ts`; the unions declared
 * here are the ones only this wire carries.
 *
 * Client and server ship apart (the hosted client against a pinned Mate), so
 * every field added after the first contract decodes when absent, to the value
 * an older server means by leaving it out; and the feed's frame decodes
 * through {@link CrewFeedFrame}, which never fails.
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import {
  ForwardCompatibleArray,
  forwardCompatibleLiterals,
  IsoDateTime,
  NonNegativeInt,
  PortSchema,
  PositiveInt,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { TakeNumber } from "./mateTask.ts";
import { ChatAttachment } from "./orchestration.ts";
import { MatePersona } from "./settings.ts";
import { ZeropsAgentId } from "./zerops.ts";
import {
  CREW_HANDLE_PATTERN,
  CREW_PIECE_STANDS,
  CREW_PULSE_KINDS,
  CREW_PULSE_STEPS,
  CREW_PULSE_WAITS,
  CREW_SESSION_REASONS,
  CrewApplyChoice,
  CrewAppState,
  CrewAttentionKind,
  CrewClaimState,
  CrewHandle,
  CrewId,
  CrewLandingMode,
  CrewMemberKind,
  CrewRunState,
  CrewStatus,
  CrewStintState,
  CrewTaskSource,
  CrewTaskState,
  FIRST_CREW_ID,
} from "./zeropsCrewStates.ts";

/** A task's stable id (`crew_assignment.assignment`); the person sees `#number`. */
export const CrewTaskId = TrimmedNonEmptyString;
export type CrewTaskId = typeof CrewTaskId.Type;

export const CrewRunId = TrimmedNonEmptyString;
export type CrewRunId = typeof CrewRunId.Type;

/**
 * A crewmate's face colour: one of the Mate tints (`MATE_TINT_IDS` in
 * `@t3tools/shared/brand`, which contracts cannot import).
 */
export const CrewTint = Schema.Literals([
  "coral",
  "amber",
  "olive",
  "sky",
  "violet",
  "rose",
  "sand",
  "slate",
]);
export type CrewTint = typeof CrewTint.Type;

/** The brief's and the job's versions, which together make a crewmate's system prompt (PRD §5.6). */
export const CrewPromptVersion = Schema.Struct({
  brief: PositiveInt,
  job: PositiveInt,
});
export type CrewPromptVersion = typeof CrewPromptVersion.Type;

/** A coding agent signed in to one account in this project (PRD §2.3 *Runs on*). */
export const CrewLogin = Schema.Struct({
  /** The provider instance id. */
  id: TrimmedNonEmptyString,
  /** What *Runs on* names it: a Mate login's label, e.g. "work", else its agent's name. */
  label: Schema.String,
  /** Absent for an agent Mate signs nobody in to. */
  agent: Schema.optional(ZeropsAgentId),
});
export type CrewLogin = typeof CrewLogin.Type;

/** One conversation of a standing crewmate; a rotation retires it and opens the next. */
export const CrewStint = Schema.Struct({
  stint: PositiveInt,
  threadId: ThreadId,
  state: CrewStintState,
  /** Why this stint was opened (a rotation's reason, *Start fresh*); `null` for the first. */
  reason: Schema.NullOr(Schema.String),
  /** The summary of this stint's last compaction, for the compaction row's expansion. */
  lastCompactSummary: Schema.NullOr(Schema.String),
  startedAt: IsoDateTime,
  retiredAt: Schema.NullOr(IsoDateTime),
});
export type CrewStint = typeof CrewStint.Type;

/**
 * Why a session opened, as the snapshot says it. `budget` is a reason past sessions opened with,
 * at a run's spending cap; no session opened now can open with it (`CREW_SESSION_REASONS`).
 */
export const CrewSessionReason = Schema.Literals([...CREW_SESSION_REASONS, "unknown"]);
export type CrewSessionReason = typeof CrewSessionReason.Type;

const knownSessionReasons = new Set<string>(CREW_SESSION_REASONS);
const LastSessionReason = Schema.NullOr(CrewSessionReason);

/** An engine crewmate's sessions in its one conversation: how many, and why the last one opened. */
export const CrewSessions = Schema.Struct({
  count: NonNegativeInt,
  /**
   * `null` while its first session is its only one. A reason from a newer server decodes as
   * `unknown` rather than leaving the crew undrawn: read from the raw value, since a field
   * default checks the encoded side first.
   */
  lastReason: Schema.Unknown.pipe(
    Schema.decodeTo(
      LastSessionReason,
      SchemaTransformation.transform<typeof LastSessionReason.Encoded, unknown>({
        decode: (raw) =>
          raw === null
            ? null
            : typeof raw === "string" && knownSessionReasons.has(raw)
              ? (raw as CrewSessionReason)
              : "unknown",
        encode: (reason) => reason,
      }),
    ),
  ),
});
export type CrewSessions = typeof CrewSessions.Type;

export const CrewCheckState = Schema.Literals(["running", "passed", "failed"]);
export type CrewCheckState = typeof CrewCheckState.Type;

/** A run of the crewmate's *Check command* in its copy. */
export const CrewCheck = Schema.Struct({
  state: CrewCheckState,
  /** A failed run's last line of output, which the person is told; empty for any other. */
  output: Schema.String,
  /** When the check of a piece under way began; absent for any other, and from an older server. */
  startedAt: Schema.optionalKey(IsoDateTime),
});
export type CrewCheck = typeof CrewCheck.Type;

/**
 * A writer's copy of the code (its lane). `unheld` is a pool builder with no
 * copy, which it holds only while its crew works: the next run's start gets it
 * one; `creating` and `setting-up` are its copy being made (PRD §4.7);
 * `conflicts` is a merge-in stopped on unmerged paths; `frozen` is its dev
 * service redeploying (landings, WIP and setup wait); `missing` is a copy whose
 * directory is gone until recovery puts it back; `failed` is a copy Apply,
 * a run's start or recovery could not make; `waiting` is a pool builder whose
 * pool has no free copy, which asks again by itself once one may be free.
 */
export const CrewLaneState = Schema.Literals([
  "unheld",
  "creating",
  "setting-up",
  "ready",
  "conflicts",
  "frozen",
  "missing",
  "failed",
  "waiting",
]);
export type CrewLaneState = typeof CrewLaneState.Type;

export const CrewLaneSummary = Schema.Struct({
  /** `crew/<crew>-<handle>`. */
  branch: TrimmedNonEmptyString,
  /** Commits ahead of your tree. */
  ahead: NonNegativeInt,
  insertions: NonNegativeInt,
  deletions: NonNegativeInt,
  /** Changes in the copy no commit holds yet, as last read; *Land now* commits them first. */
  dirty: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
  /** The copy's latest check; `null` before its first. */
  check: Schema.NullOr(CrewCheck),
  state: CrewLaneState,
  /**
   * The setup command while `setting-up`; the reason while `failed`; who has the pool's copies
   * while `waiting`; otherwise `null`.
   */
  detail: Schema.NullOr(Schema.String),
  /** When making the copy started; absent where its server did not record it. */
  startedAt: Schema.optionalKey(IsoDateTime),
  /** When the copy stood, made; absent until then, on a failed copy, and where not recorded. */
  stoodAt: Schema.optionalKey(IsoDateTime),
});
export type CrewLaneSummary = typeof CrewLaneSummary.Type;

/**
 * The crewmate's own app on its crew port (PRD §5.7). `port` is `null` when its
 * service has more crewmates than crew ports; `url` is the port's public
 * subdomain URL, `null` until the port is routed. `failure` says, in plain
 * words, why its last start failed (`port 3001 is busy`); absent while it
 * runs, once it is run again, and before it was ever run.
 */
export const CrewApp = Schema.Struct({
  state: CrewAppState,
  port: Schema.NullOr(PortSchema),
  url: Schema.NullOr(Schema.String),
  failure: Schema.optional(Schema.String),
});
export type CrewApp = typeof CrewApp.Type;

export const Crewmate = Schema.Struct({
  handle: CrewHandle,
  displayName: TrimmedNonEmptyString,
  tint: CrewTint,
  kind: CrewMemberKind,
  /** The job's first line, for the row and the chat header. */
  jobFirstLine: Schema.String,
  /** Always `promptVersions.current.job`, for the header's `Job v4` chip. */
  jobVersion: PositiveInt,
  /**
   * `running`: what the current stint's session was started with, `null` before
   * its first turn. `current`: what the crew home holds now. A crewmate whose
   * `running` is older than `current` is pending ("v5 at next turn").
   */
  promptVersions: Schema.Struct({
    running: Schema.NullOr(CrewPromptVersion),
    current: CrewPromptVersion,
  }),
  login: CrewLogin,
  /** `null`: the login's default model. */
  model: Schema.NullOr(TrimmedNonEmptyString),
  /** `null`: the login's default effort. */
  effort: Schema.NullOr(TrimmedNonEmptyString),
  /**
   * How it works and talks, said after its job (`crewmates.yaml`); `null`: none. Absent from a Mate
   * that keeps no persona for a crewmate.
   */
  persona: Schema.optionalKey(Schema.NullOr(MatePersona)),
  /** Always `kind !== "writer"`. */
  readOnly: Schema.Boolean,
  /**
   * Where its copy lives: its dev service, or the pool container it holds; `null` for a read-only
   * crewmate, and for a pool builder that holds no copy (its lane `unheld`).
   */
  host: Schema.NullOr(TrimmedNonEmptyString),
  /**
   * The part it works in alone (Works in), its dev service or pool: the builder of that part.
   * Absent: it works anywhere.
   */
  part: Schema.optionalKey(TrimmedNonEmptyString),
  /** The current stint's thread; `null` before the crewmate's first turn. */
  currentThreadId: Schema.NullOr(ThreadId),
  /** Every stint, oldest first — *Previous conversations*. Empty on the engine. */
  stints: Schema.Array(CrewStint),
  /**
   * The engine conversation the crewmate talks in, which `currentThreadId` repeats; absent on a V1
   * Mate, whose crewmates talk in stints.
   */
  conversationId: Schema.optionalKey(TrimmedNonEmptyString),
  /** Its sessions on the engine, in place of `stints`; absent on a V1 Mate. */
  sessions: Schema.optionalKey(CrewSessions),
  /** The current stint's context against its window; `null` before a turn reports it. */
  context: Schema.NullOr(Schema.Struct({ tokens: NonNegativeInt, window: PositiveInt })),
  /** Compactions in the current stint. */
  compactions: NonNegativeInt,
  memory: Schema.Struct({ entries: NonNegativeInt, unfiled: NonNegativeInt }),
  /** The one task it works on (not queued, landed, parked or discarded). */
  openTaskId: Schema.NullOr(CrewTaskId),
  /** Its queued tasks, oldest first — the order they start in. */
  queuedTaskIds: Schema.Array(CrewTaskId),
  /** `null` exactly when `readOnly`. */
  lane: Schema.NullOr(CrewLaneSummary),
  /** `null` exactly when `readOnly`. */
  app: Schema.NullOr(CrewApp),
  /**
   * Its last ask to show its work on a dev service lapsed unanswered: which service, and when.
   * Gone at its next ask, or once it reports its piece. Absent otherwise, and from an older server.
   */
  claimLapsed: Schema.optionalKey(Schema.Struct({ host: TrimmedNonEmptyString, at: IsoDateTime })),
  /**
   * Its copy did not start on the dev service at its last Show on dev: which service, and why in
   * plain words (`port 3000 is busy`). Gone at its next ask. Absent otherwise, and from an older
   * server.
   */
  showFailure: Schema.optionalKey(
    Schema.Struct({ host: TrimmedNonEmptyString, reason: Schema.String }),
  ),
  /**
   * Its next turn waits for its Mate's update: one the person asked for holds the crew's own turns
   * while only the crew's work keeps the Mate busy. Gone once the update passes or lets the crew go. Absent
   * otherwise, and from an older server.
   */
  heldForUpdate: Schema.optionalKey(Schema.Literal(true)),
});
export type Crewmate = typeof Crewmate.Type;

/**
 * What a dev service's own dev server serves right now, read from the running
 * process rather than assumed (CONCEPT §3.3). `unknown`: not running, or
 * serving neither your tree nor a crewmate's copy.
 */
export const CrewServed = Schema.Union([
  Schema.Struct({ by: Schema.Literal("tree") }),
  Schema.Struct({ by: Schema.Literal("crewmate"), handle: CrewHandle }),
  Schema.Struct({ by: Schema.Literal("unknown") }),
]);
export type CrewServed = typeof CrewServed.Type;

export const CrewHost = Schema.Struct({
  host: TrimmedNonEmptyString,
  /**
   * Your tree on the service: its branch (`null` when detached) and HEAD, as
   * the engine last read them — *Changes* diffs `<head>..crew/<crew>-<handle>`.
   * `null` before the engine has read them.
   */
  integration: Schema.NullOr(
    Schema.Struct({
      branch: Schema.NullOr(TrimmedNonEmptyString),
      head: TrimmedNonEmptyString,
    }),
  ).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  /**
   * Declared once per dev service (PRD §5.7); empty until *Add crew ports* is
   * done. `routed` is whether the subdomain routes the port; `null` when the
   * engine cannot know (not confirmed).
   */
  crewPorts: Schema.Array(
    Schema.Struct({
      port: PortSchema,
      routed: Schema.NullOr(Schema.Boolean).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
    }),
  ),
  served: CrewServed,
  /** The Show-on-dev claim; `handle` is its holder or requester, `null` in `none`. */
  claim: Schema.Struct({
    state: CrewClaimState,
    handle: Schema.NullOr(CrewHandle),
    requestId: Schema.optionalKey(Schema.String),
    refusal: Schema.optionalKey(Schema.Literals(["missing-server", "unreadable"])),
    /** *Allow* was pressed while the crewmate's turn ran; the claim turn goes out at its end. */
    grantWaiting: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
  }),
});
export type CrewHost = typeof CrewHost.Type;

export const CrewReviewVerdict = Schema.Literals(["accept", "reject"]);
export type CrewReviewVerdict = typeof CrewReviewVerdict.Type;

export const CrewReview = Schema.Struct({
  verdict: CrewReviewVerdict,
  note: Schema.String,
  /** The reviewing crewmate; `null` when you reviewed it. */
  by: Schema.NullOr(CrewHandle),
});
export type CrewReview = typeof CrewReview.Type;

const acceptAct = Schema.Literals(["land", "landNow"]);
export const CrewAccept = Schema.Union([
  Schema.Struct({
    act: acceptAct,
    version: NonNegativeInt,
    again: Schema.optionalKey(Schema.Literal("index-lock")),
  }),
  Schema.Struct({
    act: acceptAct,
    not: forwardCompatibleLiterals([
      "reviewers",
      "builder-works",
      "mate-works",
      "redeploys",
      "on-dev",
      "copy-busy",
      "accepted",
    ]),
    line: TrimmedNonEmptyString,
    service: Schema.optionalKey(TrimmedNonEmptyString),
  }),
]);
export type CrewAccept = typeof CrewAccept.Type;

/** The page's own name for one press, kept while it does not know its answer; a message's is its id. */
export const CrewPressId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9#-]{16,256}$/u));

/** A task on the board (PRD §6.1). */
export const CrewTask = Schema.Struct({
  id: CrewTaskId,
  /** `#N`, per crew, increasing. */
  number: PositiveInt,
  title: TrimmedNonEmptyString,
  owner: CrewHandle,
  state: CrewTaskState,
  /** What it is at and who has to act on it, as every surface says it; absent from an older server. */
  standing: Schema.optionalKey(forwardCompatibleLiterals(CREW_PIECE_STANDS)),
  source: CrewTaskSource,
  /** The Zerops user whose press or message created it; `null` for a task the lead started without asking. */
  createdBy: Schema.NullOr(TrimmedNonEmptyString),
  /**
   * The press of the message that opened it, by its page's own name: that page tells by it what
   * became of the message. Absent for any other task, and from an older server.
   */
  pressId: Schema.optionalKey(CrewPressId),
  createdAt: IsoDateTime,
  dependsOn: Schema.Array(CrewTaskId),
  /** Marked as unrelated work: its dispatch starts a fresh conversation. */
  fresh: Schema.Boolean,
  /** The objective. */
  brief: Schema.String,
  /** Empty when none was given. */
  doneWhen: Schema.String,
  /**
   * What the task's card says beside its brief — for one task of a fan-out,
   * who else the message went to and which part is this crewmate's (PRD §5.3);
   * `null` when the card says nothing more.
   */
  note: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  attempts: NonNegativeInt,
  /** Why it went to `rework` or `parked`. */
  reason: Schema.NullOr(Schema.String),
  /** The crewmate's question while `blocked`. */
  question: Schema.NullOr(Schema.String),
  /**
   * `blocked`, its question went to its Mate, who alone can give what it needs:
   * it waits for the Mate, never on the person. Absent otherwise, and from a Mate older than it.
   */
  waitsFor: Schema.optionalKey(Schema.Literal("mate")),
  /**
   * `working`, its crewmate ended its turns with nothing left to do for now: it goes on when its
   * lead writes or a piece lands. Absent otherwise, and from a Mate older than it.
   */
  waitsForWord: Schema.optionalKey(Schema.Literal(true)),
  /**
   * `parked`, its run's lead has it first: the lead tries it again, starts it afresh or changes the
   * plan, and the person is asked (an `attention` row) only once the lead's turn for it ended with
   * it still stopped. Absent otherwise, and from a Mate older than it.
   */
  withLead: Schema.optionalKey(Schema.Literal(true)),
  /** Paths edited in your tree that its landing waits on (`waiting-on-you`). */
  waitingOn: Schema.Array(Schema.String),
  /** Its change against your tree; `null` before the first commit. */
  diffStat: Schema.NullOr(Schema.Struct({ insertions: NonNegativeInt, deletions: NonNegativeInt })),
  /** A review piece's last report: its reviewer's notes. `null` for any other piece. */
  report: Schema.NullOr(Schema.String),
  check: Schema.NullOr(CrewCheck),
  review: Schema.NullOr(CrewReview),
  /** The landing commit in your tree. */
  landedCommit: Schema.NullOr(TrimmedNonEmptyString),
  /**
   * When it went into your tree — the Crew tab dates its row in "In Fen's
   * code" by it; `null` before, and from an older server, which says nothing.
   */
  landedAt: Schema.NullOr(IsoDateTime).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  /**
   * A landed task whose landing went out: its patch is on a branch of the copy's origin, as the
   * Mate last read it. `false` too while that was never read: see `landedNotDelivered`.
   */
  delivered: Schema.Boolean,
  /**
   * The branch of the copy's origin its landing went out on, where it went out: the Draft on that
   * branch carries it. Absent while it did not go out, and from an older server.
   */
  deliveredOn: Schema.optionalKey(TrimmedNonEmptyString),
  /** When the person accepted it into the plan; absent for a piece never proposed, or from an older server. */
  acceptedAt: Schema.optionalKey(IsoDateTime),
  /** The last question asked on it, as the person answered it; absent before one, or from an older server. */
  answered: Schema.optionalKey(
    Schema.Struct({ question: Schema.String, answer: Schema.String, at: IsoDateTime }),
  ),
  /** When its latest attempt started; absent before one, or from an older server. */
  startedAt: Schema.optionalKey(IsoDateTime),
  /** When its first attempt started: a send-back starts another; absent as `startedAt`. */
  begunAt: Schema.optionalKey(IsoDateTime),
  /**
   * A builder's own piece: the person's message opened it in the builder's conversation while no
   * run was on, and its Mate opens its Draft once it lands. Absent for any other.
   */
  direct: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The version its work is at: each time its builder's work changes, the next. A verdict and a
   * Land hold for one version. 0 before its first turn ended; absent from an older server.
   */
  version: Schema.optionalKey(NonNegativeInt),
  /** Null where the piece offers no Accept. Older frames omit the answer. */
  accept: Schema.optionalKey(Schema.NullOr(CrewAccept)),
  /**
   * A built piece its crewmates still review: their handles. The person's Accept waits for them,
   * and their verdict comes as `review`. Absent otherwise, and from an older server.
   */
  reviewing: Schema.optionalKey(Schema.Array(CrewHandle)),
  /**
   * A built piece its lead judges, also early beside its reviewers: whether the lead's turn running
   * now is about it. Absent for any other piece, and from an older server.
   */
  leadAtIt: Schema.optionalKey(Schema.Boolean),
  /**
   * A review piece: the piece it reviews. It is done (`reviewed`) once its reviewer reports, and
   * nobody lands it: its `verdict` moves that piece. Absent for any other piece.
   */
  reviews: Schema.optionalKey(CrewTaskId),
  /**
   * A review piece's verdict on the piece it reviews, once given, and when its reviewer gave it
   * (absent from an older server).
   */
  verdict: Schema.optionalKey(
    Schema.Struct({
      verdict: CrewReviewVerdict,
      note: Schema.String,
      /** The version of that piece it judged; absent from an older server. */
      version: Schema.optionalKey(PositiveInt),
      at: Schema.optionalKey(IsoDateTime),
    }),
  ),
});
export type CrewTask = typeof CrewTask.Type;

/** "Stop at 80 % of the usage window"; `null` when the option is off. */
const CrewUsageStop = Schema.NullOr(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
);

/**
 * How a run works, as its start gives it (PRD §4.8); `start` carries exactly these. A run has no
 * spend or time limit. Its usage stop is each login's: a login whose plan reaches it holds only the
 * crewmates on it, until it renews or the person lets that login go past it (`passStop`).
 */
export const CrewRunOptions = Schema.Struct({
  /** "Stop at 80 % of the usage window"; `null` when the option is off. */
  stopAtUsagePercent: CrewUsageStop,
  landing: CrewLandingMode,
  /** "The crew may show work on dev" (otherwise the person grants each claim). */
  devGrant: Schema.Boolean,
});
export type CrewRunOptions = typeof CrewRunOptions.Type;

/**
 * Why a run is paused or over: your press, or a refused dispatch. `budget`, `time` and `usage` are
 * reasons past runs paused or ended with, at the spend or time limit or the usage stop they were
 * started with; no run pauses with them now: a usage stop holds only its own login's crewmates.
 */
export const CrewRunReason = Schema.Literals(["person", "budget", "time", "usage", "refused"]);
export type CrewRunReason = typeof CrewRunReason.Type;

/**
 * Where a run came from: the engine conversation whose crew card started it, and the Board task
 * whose chapter that card stands in (HQ's id of a task its person took on this Mate), which the
 * run's Mate tells HQ the run's progress on. Absent `task`: a run for no Board task.
 */
export const CrewRunFrom = Schema.Struct({
  conversationId: TrimmedNonEmptyString,
  task: Schema.optionalKey(TrimmedNonEmptyString),
  /** The take number of `task`'s brief, which the Mate names as it takes the start. */
  take: Schema.optionalKey(TakeNumber),
  /**
   * The conversation's item the run's card stands in: the conversation keeps it in view while the
   * run lives. Absent where the press came from no card.
   */
  item: Schema.optionalKey(TrimmedNonEmptyString),
  /**
   * The conversation's last item drawn when the run was started (a message's or a note's id as
   * the conversation shows it), which the Mate names as it takes the start: where a run with no
   * chapter for its task stands. Absent from an older Mate, and before the conversation has one.
   */
  itemId: Schema.optionalKey(TrimmedNonEmptyString),
});
export type CrewRunFrom = typeof CrewRunFrom.Type;

/** The open Draft of this Mate a run works in, as its card names it: its change's number. */
export const CrewRunDraftKey = Schema.Struct({
  number: PositiveInt,
});
export type CrewRunDraftKey = typeof CrewRunDraftKey.Type;

/**
 * A crew's start as a person's Take carries it to HQ (`HqTakeTaskRequest.crew`), which hands it
 * back to the Mate with the taken task: the run's options and its Draft. The Mate adds where it
 * came from (its main conversation and the task) and the task's title as the goal.
 */
export const CrewTakeStart = Schema.Struct({
  ...CrewRunOptions.fields,
  draft: Schema.optionalKey(CrewRunDraftKey),
});
export type CrewTakeStart = typeof CrewTakeStart.Type;

/** A Take onto a crew of the Mate: the crew's id and its start. */
export const CrewTake = Schema.Struct({ crewId: CrewId, start: CrewTakeStart });
export type CrewTake = typeof CrewTake.Type;

/**
 * A run its Start recorded that waits for its builders' copies to hold its code: the card its press
 * came from, the Draft (absent: main), and how many builders' copies are still on their way there.
 */
export const CrewRunStarting = Schema.Struct({
  /** Its id: *Stop* on a start still waiting names it. */
  run: Schema.optionalKey(TrimmedNonEmptyString),
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  draft: Schema.optionalKey(CrewRunDraftKey),
  /** The Board task the run is for (`CrewRunFrom.task`): the crew holds it while it starts. */
  task: Schema.optionalKey(TrimmedNonEmptyString),
  waiting: NonNegativeInt,
  /**
   * Builders whose copy holds work no Draft has, which the start waits on: the Mate is asked to
   * land or discard it and to start again (`startAgain`); `text`, what stands in the way.
   */
  held: Schema.optionalKey(
    Schema.Array(Schema.Struct({ handle: CrewHandle, text: TrimmedNonEmptyString })),
  ),
});
export type CrewRunStarting = typeof CrewRunStarting.Type;

/**
 * A task given to a crew while another crew of its Mate has its turn (a Mate's crews work one at a
 * time, and a crew's turn lasts until its Mate has shipped what it landed): its run begins once
 * that turn ends. When it was given, its title, and where its start came from: the conversation,
 * the Board task it is for (`from.task`), as its run's will be, the crew-run card pressed
 * (`ask`), and the open Draft its run will work in (`draft`; absent: main), which it holds from
 * the press on. `behind`: the crew whose turn it waits out, by name. Each is absent from an older
 * server.
 */
export const CrewUpNext = Schema.Struct({
  at: IsoDateTime,
  task: Schema.optionalKey(TrimmedNonEmptyString),
  from: Schema.optionalKey(CrewRunFrom),
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  draft: Schema.optionalKey(CrewRunDraftKey),
  behind: Schema.optionalKey(TrimmedNonEmptyString),
  /**
   * What *Don't start it* names (`dropUpNext`); absent where the start is a Board task's, which
   * *Put back* gives back, and from an older Mate, which can't take any other off.
   */
  key: Schema.optionalKey(TrimmedNonEmptyString),
});
export type CrewUpNext = typeof CrewUpNext.Type;

/**
 * A task that waited up next and could not start when its crew's turn came, so the crew dropped
 * it: when, and where its start came from (`CrewUpNext`'s `from` and `ask`). The card pressed says
 * so in place, with what stops it now, until a start is given again.
 */
export const CrewMissedTurn = Schema.Struct({
  at: IsoDateTime,
  /** Why it could not start, in the crew's words; absent from an older Mate. */
  why: Schema.optionalKey(Schema.String),
  from: Schema.optionalKey(CrewRunFrom),
  ask: Schema.optionalKey(TrimmedNonEmptyString),
});
export type CrewMissedTurn = typeof CrewMissedTurn.Type;

/**
 * How one of a Mate's crews holds a Board task taken on the Mate: its run works it, or its start
 * waits, getting its copies or up next behind another crew.
 */
export const CrewTaskHold = Schema.Literals(["works", "waits"]);
export type CrewTaskHold = typeof CrewTaskHold.Type;

/** How one of the Mate's crews holds a Board task, and the take number its run was begun with. */
export interface TaskHeldByCrew {
  readonly hold: CrewTaskHold;
  readonly take?: number;
}

/** The crew's latest run in any state; the run dialog takes its defaults from it. */
export const CrewRun = Schema.Struct({
  id: CrewRunId,
  state: CrewRunState,
  reason: Schema.NullOr(CrewRunReason),
  /** The refusal's own words for `refused`; otherwise `null`. */
  reasonDetail: Schema.NullOr(Schema.String),
  /** The Zerops user who pressed Start. */
  startedBy: TrimmedNonEmptyString,
  startedAt: IsoDateTime,
  /** The crew-run card whose press started it; absent for any other run. */
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  /** The conversation the run reports to when it ends; absent for a run started elsewhere. */
  from: Schema.optionalKey(CrewRunFrom),
  /** The Draft the run works in; absent for a run of its own. Its title is HQ's. */
  draft: Schema.optionalKey(
    Schema.Struct({
      number: PositiveInt,
      branch: TrimmedNonEmptyString,
    }),
  ),
  /**
   * A run in no Draft: each dev service its builders land into and the branch it had checked out
   * as the run started (`null` where none was read). Absent for a run in a Draft, and
   * from a Mate that does not say.
   */
  lands: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ host: TrimmedNonEmptyString, branch: Schema.NullOr(TrimmedNonEmptyString) }),
    ),
  ),
  /**
   * The time the crew has worked in the run — running with a crew turn
   * running; paused time and time the crew sat idle are left out. An older
   * server counts wall time running, idle time included; a client reads
   * either the same way.
   */
  elapsedMs: NonNegativeInt,
  /**
   * While a crew turn runs, when `elapsedMs` was read: the clock runs on from there. `null` while
   * it stands (nobody works); absent from a Mate that does not say, read as standing.
   */
  countingFrom: Schema.optionalKey(Schema.NullOr(IsoDateTime)),
  /** While it is paused, when it paused; absent otherwise, and from a Mate that does not say. */
  pausedAt: Schema.optionalKey(IsoDateTime),
  spentUsd: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  /**
   * The fullest usage window of the logins the run uses, of those its stop still holds (not let
   * past it); `null` when none reports any.
   */
  usagePercent: Schema.NullOr(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }))),
  /** The login whose window that is; absent where none reports any, and from a Mate that does not say. */
  usageLogin: Schema.optionalKey(TrimmedNonEmptyString),
  options: CrewRunOptions,
});
export type CrewRun = typeof CrewRun.Type;

/** One owned attempt. A restart ends running attempts and the engine carries each on from its recorded stage; a person continues only an ambiguous one. */
export const CrewOperation = Schema.Struct({
  id: Schema.String,
  crew: Schema.String,
  handle: CrewHandle,
  taskId: Schema.NullOr(CrewTaskId),
  kind: Schema.Literals(["dispatch", "checkpoint", "check", "landing", "rebuild"]),
  stage: Schema.String,
  confirmedStage: Schema.String,
  status: Schema.Literals([
    "running",
    "succeeded",
    "failed",
    "interrupted",
    "continued",
    "discarded",
  ]),
  startedBy: Schema.String,
  resumeState: CrewTaskState,
  targets: Schema.Struct({
    host: Schema.NullOr(Schema.String),
    path: Schema.NullOr(Schema.String),
    ref: Schema.NullOr(Schema.String),
    threadId: Schema.NullOr(Schema.String),
    commandId: Schema.NullOr(Schema.String),
    attempt: Schema.Number,
  }),
  result: Schema.Unknown,
  detail: Schema.NullOr(Schema.String),
  startedAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type CrewOperation = typeof CrewOperation.Type;

/** One *Needs you* row (PRD §4.3 item 4, §5.5). */
export const CrewAttention = Schema.Struct({
  /** Stable across snapshots while the row stands. */
  id: TrimmedNonEmptyString,
  kind: CrewAttentionKind,
  operation: Schema.optional(CrewOperation),
  copyAssignment: Schema.optional(
    Schema.Struct({
      threadId: ThreadId,
      currentPath: Schema.NullOr(Schema.String),
      crewPath: Schema.String,
      source: Schema.Literal("crew-stint"),
    }),
  ),
  /** Whose row it is (the asker, the lander, the lead for a plan). */
  handle: Schema.NullOr(CrewHandle),
  taskId: Schema.NullOr(CrewTaskId),
  /**
   * The question for `question`; the reason for `parked` and `cant-start`; the
   * check's last line for `check-failed`; why its last turn ended for `stalled`;
   * the review's note for `sent-back`; the piece it waits for, by title, for
   * `dependency-elsewhere`.
   */
  text: Schema.NullOr(Schema.String),
  /** What an answer to this row answers (`answer.replyKey`); absent where the row takes none. */
  replyKey: Schema.optionalKey(TrimmedNonEmptyString),
  /** The answers a `question` offers to pick from, 2 to 4; absent where it offers none. */
  choices: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Your tree's paths for `landing-wait`; the conflicting paths for `conflict`. */
  paths: Schema.Array(Schema.String),
  /** The dev service for `show-on-dev`. */
  host: Schema.NullOr(TrimmedNonEmptyString),
  /** A start's `draft-refused` row: the card whose press it was, which says it in place. */
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  /**
   * A start's `draft-refused` row a builder's copy refused because it holds the crew's earlier
   * landings that no Draft has yet: the Mate ships them, and nothing of them is dropped.
   */
  unshipped: Schema.optionalKey(Schema.Literal(true)),
  /**
   * A `usage-limit` row's limit: the login that holds its crewmates and when it lifts by itself
   * (`null`: unsaid). Held at the run's usage stop, `stop` is that stop and `percent` how full the
   * plan is; absent both, its plan refused a turn at its own limit. `handles`: every crewmate it
   * holds, in the crew's order (`handle` is the first); absent from an older server, whose row
   * holds its `handle` alone.
   */
  limit: Schema.optionalKey(
    Schema.Struct({
      login: TrimmedNonEmptyString,
      resetsAt: Schema.NullOr(IsoDateTime),
      percent: Schema.optionalKey(Schema.Number),
      stop: Schema.optionalKey(Schema.Number),
      handles: Schema.optionalKey(Schema.Array(CrewHandle)),
    }),
  ),
  /**
   * A `finish-left` row whose finish was refused because what the run landed is no longer where
   * the crew put it: no finish succeeds, and *Stop* keeps and reports what landed.
   */
  unverified: Schema.optionalKey(Schema.Literal(true)),
  /**
   * A `parked` row whose crewmate's agent refused its turns (its quota, its model, its key), in the
   * agent's own words (`text`), while the crewmate still runs on the login and model that refused:
   * another model is its way on. Absent once it runs on another, where trying again is.
   */
  agentRefused: Schema.optionalKey(Schema.Literal(true)),
  /**
   * *Try again* does what the row's text says did not happen: a `delivery-failed` row's delivery
   * goes once more, an `interrupted` one's copy is read again. Absent: it can't go again.
   */
  retry: Schema.optionalKey(Schema.Literal(true)),
  /**
   * Since when the row stands; for `stalled`, when the task's last turn ended;
   * for `review-wait`, when the task went into review.
   */
  at: IsoDateTime,
});
export type CrewAttention = typeof CrewAttention.Type;

/**
 * A row's kind as every list of what waits names it (the crew's digest, its open vocabulary): a
 * `parked` row its crewmate's agent refused (`agentRefused`) is `agent-refused`, whose way on is
 * another model; any other row its own kind.
 */
export const crewNeedKind = (row: Pick<CrewAttention, "kind" | "agentRefused">): string =>
  row.kind === "parked" && row.agentRefused === true ? "agent-refused" : row.kind;

/**
 * A copy of the code kept as its crewmate left the crew, which only a person's `copyDrop` lets go.
 * No run waits for it, so it is no row of `attention`. `files`: what only this copy holds, `null`
 * where that couldn't be read; `commits`: how many commits are in no code of yours, 0 with
 * `commitsUnread` where git couldn't count them.
 */
export const CrewKeptCopy = Schema.Struct({
  id: TrimmedNonEmptyString,
  handle: CrewHandle,
  displayName: TrimmedNonEmptyString,
  host: Schema.NullOr(TrimmedNonEmptyString),
  files: Schema.NullOr(Schema.Array(Schema.String)),
  commits: NonNegativeInt,
  commitsUnread: Schema.optionalKey(Schema.Literal(true)),
  at: IsoDateTime,
});
export type CrewKeptCopy = typeof CrewKeptCopy.Type;

/** The crew as a whole, for the section's header and brief row. */
export const CrewSummary = Schema.Struct({
  name: TrimmedNonEmptyString,
  /** What it works on: its brief's title, or what its lead planned, for a run on that plan alone. */
  briefTitle: Schema.String,
  briefVersion: PositiveInt,
  /** The brief's first two lines. */
  briefExcerpt: Schema.String,
  /** The crew card whose press set the crew up (`crew.yaml`'s `ask`); absent for any other crew. */
  ask: Schema.optionalKey(TrimmedNonEmptyString),
  /** When the crew was created (first applied); absent where its server did not record it. */
  createdAt: Schema.optionalKey(IsoDateTime),
  /**
   * `true`: the crew's lead asks the person to accept the pieces it plans before they start
   * (`crew.yaml`'s `leadAsksFirst`). Absent: they start as planned, the crew's default. A run keeps
   * what its crew said as it started.
   */
  leadAsksFirst: Schema.optionalKey(Schema.Literal(true)),
});
export type CrewSummary = typeof CrewSummary.Type;

/**
 * A seam line in a crewmate's chat that no card carries (PRD §4.5, *Seams*):
 * a thread activity of kind {@link CREW_SEAM_ACTIVITY_KIND} on the
 * conversation the person reads at that moment, its `summary` the line's
 * words. `landed`: a task landed. `closed`: a task was accepted or landed with
 * nothing of its own to land, and closed. `saved`: a saved brief, job or login that
 * reaches this conversation later, by `apply`. `stint`: a conversation opened
 * between turns (*Start fresh*, a save applied at once) opens with its
 * reason; one opened for a turn carries the reason in that turn's card.
 * `swept`: work a restart left uncommitted in the crewmate's copy, saved by
 * the boot sweep as a WIP commit on its branch — the files and the commit.
 */
export const CREW_SEAM_ACTIVITY_KIND = "crew.seam";

export const CrewSeam = Schema.Union([
  Schema.Struct({
    seam: Schema.Literal("landed"),
    taskId: CrewTaskId,
    number: PositiveInt,
    commit: TrimmedNonEmptyString,
  }),
  Schema.Struct({ seam: Schema.Literal("closed"), taskId: CrewTaskId, number: PositiveInt }),
  Schema.Struct({ seam: Schema.Literal("saved"), apply: CrewApplyChoice }),
  Schema.Struct({
    seam: Schema.Literal("stint"),
    previousThreadId: Schema.NullOr(ThreadId),
    /** The person who opened it (*Start fresh*), by their recorded subject; absent: the crew. */
    by: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    seam: Schema.Literal("swept"),
    branch: TrimmedNonEmptyString,
    commit: TrimmedNonEmptyString,
    paths: Schema.Array(Schema.String),
  }),
]);
export type CrewSeam = typeof CrewSeam.Type;

/**
 * A dev service a writer's copy can live on: one this Mate mounts, with
 * whether its ssh environment reaches a database (a writer there declares
 * `env:` or `database: shared`); `database` is `null` until the engine read it.
 */
export const CrewDevHost = Schema.Struct({
  host: TrimmedNonEmptyString,
  database: Schema.NullOr(Schema.Boolean),
});
export type CrewDevHost = typeof CrewDevHost.Type;

/**
 * Where a crew snapshot stands on the engine, as a conversation's revision does; `view` counts the
 * frames of one step whose showing moved without a step (a dev service came up or went), absent as 0.
 */
export const CrewRevision = Schema.Struct({
  epoch: Schema.Int,
  seq: NonNegativeInt,
  view: Schema.optionalKey(NonNegativeInt),
});
export type CrewRevision = typeof CrewRevision.Type;

/**
 * One frame of the crew feed. `crew` is `null` exactly when `status` is not
 * `applied`; a status other than `applied` carries empty lists, `devHosts`
 * aside: the crewmate editor offers them before any crew exists.
 */
/**
 * Where a run started now in no Draft lands: each builder's dev service and the branch it has
 * checked out, as the Mate last read them, and `refusal`, the words a start is refused with while
 * one stands on an open Draft's branch (the start press reads the same verdict), else `null`.
 */
export const CrewLanding = Schema.Struct({
  hosts: Schema.Array(
    Schema.Struct({ host: TrimmedNonEmptyString, branch: Schema.NullOr(Schema.String) }),
  ),
  refusal: Schema.NullOr(Schema.String),
});
export type CrewLanding = typeof CrewLanding.Type;

/**
 * A crew's pulse (`CREW_PULSE_KINDS`): the one answer to whether it runs, worked out by its Mate.
 * Its sets are open: a kind, step or wait a later Mate adds reads as `unknown`, never a refusal.
 */
export const CrewPulse = Schema.Struct({
  kind: forwardCompatibleLiterals(CREW_PULSE_KINDS),
  /** Since when it has been so: its oldest turn running now, or the end of its last one. */
  since: IsoDateTime,
  /** The crewmates with a turn running now, in seat order; none while its own step runs. */
  who: Schema.Array(CrewHandle),
  step: Schema.optionalKey(forwardCompatibleLiterals(CREW_PULSE_STEPS)),
  on: Schema.optionalKey(forwardCompatibleLiterals(CREW_PULSE_WAITS)),
  /** The Mate's crew at work it waits behind, by name (`on: "crew"`); absent while unknown. */
  behind: Schema.optionalKey(TrimmedNonEmptyString),
});
export type CrewPulse = typeof CrewPulse.Type;

/** The newest finished message of a crew's crewmates: whose, its words on one line, and when. */
export const CrewSaid = Schema.Struct({
  handle: CrewHandle,
  words: TrimmedNonEmptyString,
  at: IsoDateTime,
});
export type CrewSaid = typeof CrewSaid.Type;

/**
 * How far its run is: its pieces of work done of planned, as its Board task counts them, and how
 * many of the rest are built and in review; absent from a Mate older than the count.
 */
export const CrewProgress = Schema.Struct({
  done: NonNegativeInt,
  total: NonNegativeInt,
  review: Schema.optionalKey(NonNegativeInt),
});
export type CrewProgress = typeof CrewProgress.Type;

/**
 * Which pieces make up the crew's run, by their ids in the plan's order. `tasks`: everything of
 * it, its reviews and what was dropped included; `counted`: its pieces of work agreed to, which are
 * the count every surface says, `done` of them in the code; `proposed`: how many wait for a yes.
 */
export const CrewRunWork = Schema.Struct({
  run: CrewRunId,
  tasks: Schema.Array(CrewTaskId),
  counted: Schema.Array(CrewTaskId),
  done: NonNegativeInt,
  proposed: NonNegativeInt,
});
export type CrewRunWork = typeof CrewRunWork.Type;

const CREW_RUN_PHASES = [
  "none",
  "up-next",
  "starting",
  "running",
  "paused",
  "wrapping-up",
  "paused-wrapping-up",
] as const;
export type CrewRunPhase = (typeof CREW_RUN_PHASES)[number];

export const CrewSnapshot = Schema.Struct({
  phase: Schema.optionalKey(forwardCompatibleLiterals(CREW_RUN_PHASES)),
  open: Schema.optionalKey(Schema.Boolean),
  /** The crew this frame is of; absent from a Mate of one crew, which is its first. */
  crewId: CrewId.pipe(Schema.withDecodingDefault(Effect.succeed(FIRST_CREW_ID))),
  /**
   * Every crew of the Mate, in the order they were made, this one among them; each is read through
   * a feed of its own. Absent from a Mate of one crew.
   */
  crews: Schema.Array(CrewId).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  /** The copies this crew keeps, a removed crew's too; absent where there is none. */
  copiesKept: Schema.optionalKey(Schema.Array(CrewKeptCopy)),
  /**
   * The Mate's removed crews that still keep a copy: each one's own feed says which
   * (`copiesKept`), and takes its `copyDrop`. Absent where there is none.
   */
  crewsKept: Schema.optionalKey(Schema.Array(CrewId)),
  status: CrewStatus,
  /** Rises with every change the engine records; a client keeps the highest. */
  seq: NonNegativeInt,
  /**
   * The crew owner's revision on the engine: when the crew's log began and its gapless sequence, which
   * a client compares epoch first. Absent from a V1 Mate, whose `seq` is the only order.
   */
  revision: Schema.optionalKey(CrewRevision),
  crew: Schema.NullOr(CrewSummary),
  /** The lead first, then in the crew home's order. */
  crewmates: Schema.Array(Crewmate),
  /** Every dev service a writer's copy lives on. */
  hosts: Schema.Array(CrewHost),
  board: Schema.Struct({ tasks: Schema.Array(CrewTask) }),
  run: Schema.NullOr(CrewRun),
  /** What `run` is made of; absent with no run, and from an older server. */
  work: Schema.optionalKey(CrewRunWork),
  /** A run Start recorded, still getting its copies; absent while none waits. */
  starting: Schema.optionalKey(CrewRunStarting),
  /** A run Start recorded while another crew of the Mate works, which begins once none does. */
  upNext: Schema.optionalKey(CrewUpNext),
  /** The start up next that could not start when its turn came; absent while none, and from an older server. */
  missedTurn: Schema.optionalKey(CrewMissedTurn),
  attention: Schema.Array(CrewAttention),
  /** Whether it runs now; absent while no run of it is on, starts or is up next, and from an older server. */
  pulse: Schema.optionalKey(CrewPulse),
  /** Who has a turn running, in seat order, while it has no pulse; absent beside one, and from an older server. */
  turns: Schema.optionalKey(Schema.Array(CrewHandle)),
  /** Its crewmates' newest finished message; absent before one, and from an older server. */
  said: Schema.optionalKey(CrewSaid),
  /** Its run's pieces; absent while it has no pulse or no piece, and from an older server. */
  progress: Schema.optionalKey(CrewProgress),
  operations: Schema.optional(Schema.Array(CrewOperation)),
  /** Where a writer's copy may live (the crewmate editor's *Service*); empty where crew mode is off. */
  devHosts: Schema.Array(CrewDevHost).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  /**
   * Landed tasks the Mate read as not gone out yet (no branch of the copy's origin holds their
   * patch); one never read counts here no more than in `delivered`.
   */
  landedNotDelivered: NonNegativeInt,
  /**
   * Landed tasks the Mate reads for whether they went out and has not read yet: they claim
   * neither. Absent from a Mate that does not say.
   */
  landedUnread: Schema.optionalKey(NonNegativeInt),
  /** Where a run started now in no Draft lands; absent before the Mate read it, and from an older server. */
  landing: Schema.optionalKey(CrewLanding),
  /** The engine's last failure the section should show; `null` when none stands. */
  lastError: Schema.NullOr(Schema.String),
});
export type CrewSnapshot = typeof CrewSnapshot.Type;

/** A crew feed frame this build could not decode (see {@link CrewFeedFrame}). */
export const CrewFrameUndecodable = Schema.TaggedStruct("CrewFrameUndecodable", {});
export type CrewFrameUndecodable = typeof CrewFrameUndecodable.Type;

const decodeSnapshotOption = Schema.decodeUnknownOption(CrewSnapshot);

/**
 * The crew feed's wire codec. A frame this build cannot decode — a server
 * newer than the client, or older in a way no default covers — decodes as
 * {@link CrewFrameUndecodable} instead of failing: a stream chunk that fails
 * to decode takes the whole connection down with it (effect's `RpcClient`
 * dies on it), and every other feed of the Mate with it. The client reads an
 * undecodable frame as a Mate whose crew it cannot show. Encoding is the
 * snapshot's own.
 */
export const CrewFeedFrame = Schema.Unknown.pipe(
  Schema.decodeTo(
    Schema.Union([CrewSnapshot, CrewFrameUndecodable]),
    SchemaTransformation.transform<
      typeof CrewSnapshot.Encoded | typeof CrewFrameUndecodable.Encoded,
      unknown
    >({
      decode: (raw) =>
        Option.isSome(decodeSnapshotOption(raw))
          ? (raw as typeof CrewSnapshot.Encoded)
          : { _tag: "CrewFrameUndecodable" },
      encode: (frame) => frame,
    }),
  ),
);
export type CrewFeedFrame = typeof CrewFeedFrame.Type;

/**
 * `crew.taskPage`'s input: a crewmate's finished work older than the board holds, newest first,
 * from `before` (the previous page's `next`; `null` for the first page past the board).
 */
export const CrewTaskPageInput = Schema.Struct({
  /** The crew it reads. */
  crewId: CrewId,
  handle: CrewHandle,
  before: Schema.NullOr(TrimmedNonEmptyString),
  limit: Schema.optionalKey(PositiveInt),
});
export type CrewTaskPageInput = typeof CrewTaskPageInput.Type;

/**
 * How much of each crewmate's finished work (landed or dropped) an engine frame's board carries,
 * newest first; the rest pages through `crew.taskPage`. A crewmate with this many finished on the
 * board may have more.
 */
export const CREW_BOARD_FINISHED_PER_CREWMATE = 20;

/** One page of finished work; `next` reads the page after it, `null` at the oldest. */
export const CrewTaskPage = Schema.Struct({
  tasks: ForwardCompatibleArray(CrewTask),
  next: Schema.NullOr(TrimmedNonEmptyString),
});
export type CrewTaskPage = typeof CrewTaskPage.Type;

const taskRef = { taskId: CrewTaskId } as const;
/**
 * A piece as its person saw it: refused once it is at another version, and with none named. The key
 * is optional so that a page from before versions is told to reload, not that its press is malformed.
 */
const seenRef = { ...taskRef, version: Schema.optionalKey(NonNegativeInt) } as const;
const handleRef = { handle: CrewHandle } as const;
const hostRef = { host: TrimmedNonEmptyString } as const;
/**
 * The copy a removal's question showed: a crewmate seated again, or a copy made again, is another,
 * though the handle is the same.
 */
export const CrewCopyShown = Schema.Struct({
  ...handleRef,
  /** The crewmate's `currentThreadId`: seated again, it has another. */
  conversationId: Schema.NullOr(Schema.String),
  /** The copy's `startedAt`, as its `CrewLaneSummary` says it. */
  startedAt: Schema.optionalKey(IsoDateTime),
  /**
   * The files only this copy holds that the question named, as {@link CrewCopyHolds} gave them;
   * `null` where it said they couldn't be read. Absent: the question named none.
   */
  files: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
  /** The question named no work not landed: such work still refuses the removal. */
  filesOnly: Schema.optionalKey(Schema.Literal(true)),
});
export type CrewCopyShown = typeof CrewCopyShown.Type;
const runRef = { runId: CrewRunId } as const;

/**
 * Every press on a crew surface (ARCHITECTURE §6 *CrewCommand tags* plus PRD §8;
 * CONCEPT's `assign` is `taskCreate`). Commands that start a turn run admission
 * with the caller's session as the principal; the engine answers through
 * {@link CrewCommandResult} and the next snapshot, never with a sentence.
 *
 * `briefSave`, `jobSave` and `apply` carry no file content: the editors save
 * through `zerops.crew.files.put`, and these apply what is saved — `apply` the
 * whole crew home (setup, a new crewmate), `briefSave` the brief, `jobSave` one
 * crewmate's job and *Runs on*. A changed login applies only with `fresh`
 * (PRD §2.3).
 */
const crewCommandVariants = {
  apply: {
    /** The Mate's own tint, which no crewmate it gives a tint takes (`crewTints`); absent: unknown. */
    mateTint: Schema.optionalKey(CrewTint),
    /**
     * The conversation the press came from: what the person writes there waits until the crew's
     * copies are ready. Absent for a press from anywhere else; an older server ignores it.
     */
    from: Schema.optionalKey(CrewRunFrom),
    /** Start the crew's first run with the saved goal. */
    start: Schema.optionalKey(
      Schema.Struct({
        ask: Schema.optionalKey(TrimmedNonEmptyString),
        options: CrewRunOptions,
        from: Schema.optionalKey(CrewRunFrom),
        /** The open Draft the first run works in, as `start`'s. */
        draft: Schema.optionalKey(CrewRunDraftKey),
      }),
    ),
  },
  rebuildCopy: { ...handleRef },
  /** Thaws a host whose redeploy could not be read: the person says it ended. */
  thawHost: { host: Schema.String },
  operationContinue: { ...handleRef, operationId: Schema.String },
  operationDiscard: { ...handleRef, operationId: Schema.String },
  /**
   * The work a `usage-limit` row holds goes on, on `login`: a login other than the crewmate's own
   * becomes its own in the Mate's crewmate record and is applied as a fresh conversation, as a
   * saved *Runs on* is; its own login tries the same agent again, where its plan refused it.
   * `alongside`: the row's other crewmates, each moved to its own login by the same press; an
   * older server moves only the one named.
   */
  continueOn: {
    ...handleRef,
    login: TrimmedNonEmptyString,
    alongside: Schema.optionalKey(
      Schema.Array(Schema.Struct({ handle: CrewHandle, login: TrimmedNonEmptyString })),
    ),
  },
  useCrewCopy: { ...handleRef, threadId: ThreadId, expectedPath: Schema.NullOr(Schema.String) },
  start: {
    ...CrewRunOptions.fields,
    /** The crew-run card (a `crew-run` fence's key) whose press starts it; absent for any other start. */
    ask: Schema.optionalKey(TrimmedNonEmptyString),
    /**
     * The conversation the press came from (the card's): once the run finishes or stops, the crew
     * tells it once which tasks landed. Absent for any other start; an older server ignores it.
     */
    from: Schema.optionalKey(CrewRunFrom),
    /** The open Draft of this Mate the run works in; absent: the run's work is its own. */
    draft: Schema.optionalKey(CrewRunDraftKey),
    /** What the lead is told as the run begins (a task given to the crew); absent: nothing. */
    goal: Schema.optionalKey(TrimmedNonEmptyString),
  },
  pause: runRef,
  /**
   * Resumes a paused run. A landing mode given replaces how its finished pieces land; absent, the
   * run's current one stays.
   */
  resume: {
    ...runRef,
    landing: Schema.optional(CrewLandingMode),
  },
  stop: runRef,
  /**
   * *Keep going* on a login its run's usage stop holds: its crewmates go on past the stop, up to
   * their plan's own limit, for the rest of the run; every other login keeps the stop.
   */
  passStop: { ...runRef, login: TrimmedNonEmptyString },
  /**
   * The crew's start up next taken off: it waits no more. It names what the person saw up next: the
   * Board task they *Put back* (`from.task`), or on *Don't start it* a start of no Board task
   * (`CrewUpNext.key`); refused while none waits, or another one does.
   */
  dropUpNext: {
    task: Schema.optionalKey(TrimmedNonEmptyString),
    key: Schema.optionalKey(TrimmedNonEmptyString),
  },
  /**
   * The start waits on builders' copies that held work no Draft has (`CrewRunStarting.held`): the
   * Mate cleared them, and their trees go to the run's code again. Refused while none waits.
   */
  startAgain: {},
  finish: runRef,
  /** A crewmate chat's send (PRD §5.2a): steers the open task, or opens an implicit one. */
  message: {
    ...handleRef,
    text: Schema.String,
    attachments: Schema.Array(ChatAttachment),
  },
  /** *Tell the crew*: routed by its mentions (PRD §5.3). */
  tell: {
    text: TrimmedNonEmptyString,
    /** The composer's crewmate mention nodes, in the order typed. */
    mentions: Schema.Array(Schema.Struct(handleRef)),
    /** The Mate's own words, and who beside the lead reads them, each on the piece it works on. */
    also: Schema.optionalKey(
      Schema.Struct({ handles: Schema.Array(CrewHandle), text: TrimmedNonEmptyString }),
    ),
  },
  taskCreate: {
    owner: CrewHandle,
    title: TrimmedNonEmptyString,
    brief: Schema.String,
    doneWhen: Schema.String,
    dependsOn: Schema.Array(CrewTaskId),
  },
  /**
   * Only the fields present change; a queued task whose dependencies change
   * starts at once when its crewmate is free (*Drop the wait*).
   */
  taskEdit: {
    ...taskRef,
    title: Schema.optional(TrimmedNonEmptyString),
    brief: Schema.optional(Schema.String),
    doneWhen: Schema.optional(Schema.String),
    dependsOn: Schema.optional(Schema.Array(CrewTaskId)),
    /**
     * The task as the person's board showed it. The engine's crew writes an edit only over that
     * task and refuses one that carries none; a V1 server ignores it.
     */
    seen: Schema.optional(Schema.Struct({ state: CrewTaskState, attempts: NonNegativeInt })),
  },
  /** Discards one task, from any state (ARCHITECTURE §4 *Assignment*). */
  discard: taskRef,
  /** Marks a task as unrelated work: its dispatch starts a fresh conversation. */
  markFresh: taskRef,
  /**
   * *Try again*: a stopped task (`parked`) queues again and starts when its
   * crewmate is free; a queued one admission refused tries again now.
   */
  taskRetry: taskRef,
  /**
   * *Start afresh*: a started task's work so far is kept aside, and it starts again as its next
   * attempt on a fresh copy from the code as it is now, keeping its id, brief and dependencies;
   * reviews of the old attempt no longer count.
   */
  taskAfresh: taskRef,
  /** Accepts rows of the lead's plan: `proposed` → `queued`. */
  planAccept: { taskIds: Schema.NonEmptyArray(CrewTaskId) },
  planDiscard: { taskIds: Schema.NonEmptyArray(CrewTaskId) },
  /** Your review of a task in `review`. */
  review: { ...seenRef, verdict: CrewReviewVerdict, note: Schema.String },
  /** *Land* on a `ready` task; on one in `review`, your accept first (*Land it myself*). */
  land: seenRef,
  /** *Land* on a task whose crewmate never reported: WIP commit, merge-in, check, land. */
  landNow: seenRef,
  /** *Ask to resolve* a merge-in conflict: one turn as you. */
  askResolve: taskRef,
  /** *Ask to fix* a failed check: one turn as you. */
  askFix: taskRef,
  /** Answers a crewmate's question; `taskId` is `null` for the lead's own question. */
  answer: {
    ...handleRef,
    taskId: Schema.NullOr(CrewTaskId),
    /** The row's `replyKey` the person saw; without it the answer goes to what stands now. */
    replyKey: Schema.optionalKey(TrimmedNonEmptyString),
    text: TrimmedNonEmptyString,
  },
  claimGrant: { ...hostRef, requestId: Schema.optionalKey(Schema.String) },
  claimDeny: { ...hostRef, requestId: Schema.optionalKey(Schema.String) },
  /** *Back to my tree*. */
  claimRelease: hostRef,
  /** *Show on dev* pressed by you: the crewmate's request and your grant at once. */
  showOnDev: handleRef,
  startFresh: handleRef,
  briefSave: { apply: CrewApplyChoice },
  jobSave: { ...handleRef, apply: CrewApplyChoice },
  memoryEdit: { ...handleRef, entryId: TrimmedNonEmptyString, text: TrimmedNonEmptyString },
  memoryRemove: { ...handleRef, entryId: TrimmedNonEmptyString },
  forgetMemory: handleRef,
  /**
   * *Remove from crew*. A copy with unlanded commits is kept and the removal
   * refused (`unlanded-commits`) unless `discardUnlanded` — the *Discard* press.
   */
  removeCrewmate: {
    ...handleRef,
    discardUnlanded: Schema.Boolean,
    /** With `discardUnlanded`, the copy let go; any other's work refuses the removal. */
    copy: Schema.optionalKey(CrewCopyShown),
  },
  /**
   * *Drop* on a copy kept as its crewmate left the crew (`CrewKeptCopy`): `row` is its `id`, and
   * `at`, `files`, `commits` and `commitsUnread` are what it named. Work the copy holds since is kept.
   */
  copyDrop: {
    ...handleRef,
    row: TrimmedNonEmptyString,
    at: IsoDateTime,
    files: Schema.NullOr(Schema.Array(Schema.String)),
    commits: NonNegativeInt,
    commitsUnread: Schema.optionalKey(Schema.Literal(true)),
  },
  /**
   * *Remove crew*: every crewmate leaves it as *Remove from the crew* does, and the crew is gone.
   * `discardUnlanded`: a builder's work not landed goes with it, as *Remove from the crew*'s does;
   * absent or false, such work refuses the removal. `drops` are the copies whose work the
   * question named: any other's refuses the removal, as nobody was asked about it.
   */
  removeCrew: {
    discardUnlanded: Schema.optionalKey(Schema.Boolean),
    drops: Schema.optionalKey(Schema.Array(CrewCopyShown)),
  },
  /** *Look for lost crew work*: finds `crew/*` branches no crewmate owns. */
  orphanScan: {},
  adopt: { ...hostRef, branch: TrimmedNonEmptyString },
  /** Gathers what *Deliver*'s draft names that the snapshot does not hold. */
  deliverDraft: {},
  appRun: handleRef,
  appStop: handleRef,
  /** *Review*: the piece's diff, read from its builder's copy against your tree. */
  pieceDiff: taskRef,
  /**
   * Where a start would land, read again: the builders' dev services' branches. Sent by a surface
   * as it says one is off main; the verdict arrives on the feed (`CrewSnapshot.landing`).
   */
  landing: {},
} as const;
export const CrewCommand = Schema.TaggedUnion(crewCommandVariants);
export type CrewCommand = typeof CrewCommand.Type;

/** Presses that also write the crews' shared home, which can happen before the crew takes them. */
export const CREW_HOME_PRESSES: ReadonlySet<CrewCommand["_tag"]> = new Set([
  "apply",
  "removeCrew",
  "removeCrewmate",
  "jobSave",
  "continueOn",
  "briefSave",
]);

/** Whether a press sent again under its `pressId` is taken once: not a read, nor a home press. */
export const crewPressKept = (command: CrewCommand): boolean =>
  !CREW_HOME_PRESSES.has(command._tag) && crewCommandReach(command).kind !== "reads";

/**
 * Each variant as it crosses the wire, naming the crew it is for (`crewId`): task ids and handles
 * repeat across a Mate's crews, so a press that named none would reach whichever crew a default
 * picked. `pressId` names the press itself, so the same one sent again is taken once; a Mate
 * without `crewPressIds` drops it and takes each one.
 */
const crewScoped = <const Fields extends Record<string, Schema.Struct.Fields>>(
  variants: Fields,
): {
  readonly [K in keyof Fields]: Fields[K] & {
    readonly crewId: typeof CrewId;
    readonly pressId: Schema.optionalKey<typeof CrewPressId>;
  };
} =>
  Object.fromEntries(
    Object.entries(variants).map(([tag, fields]) => [
      tag,
      { ...fields, crewId: CrewId, pressId: Schema.optionalKey(CrewPressId) },
    ]),
  ) as never;

/** `zerops.crew.command`'s input: a {@link CrewCommand} and the crew it is for. */
export const CrewCommandInput = Schema.TaggedUnion(crewScoped(crewCommandVariants));
export type CrewCommandInput = typeof CrewCommandInput.Type;

/**
 * Whose logins a press reaches — D6 at the crew's door. A crewmate runs on a
 * login someone signed in (PRD §2.3), and only that person may run it; so a
 * command that runs or changes the crew is refused, at its entry, for a
 * person who may not run one of the logins it reaches, and a client offers it
 * to nobody else. Nothing a crewmate does later can then trace to a press of
 * someone who may not run it: a queued task, a resumed run, a landing that
 * starts the next task.
 *
 * - `crewmates` — the named crewmates' own: a message or an answer, a new
 *   task's owner, a conversation cleared, memory, the app, Show on dev, a
 *   removal, a branch adopted as a copy;
 * - `job` — each named crewmate's, and the login the crew home now names for it;
 * - `tasks` — each task's crewmate's;
 * - `claim` — that of the crewmate the dev service's claim names;
 * - `tell` — the lead's, with a lead; else each crewmate mentioned;
 * - `crew` — every crewmate's: a run's start, resume or finish, the goal;
 * - `home` — every crewmate's, and every login the crew home names: Apply;
 * - `stops` — none: any member may stop or pause a running crew, or drop its
 *   task up next, since a colleague must be able to stop what they may not
 *   start (D6) — a runaway crew on somebody's account never waits for them;
 * - `reads` — none: a draft's facts, lost work found, ports proposed, where a start would land.
 */
export type CrewCommandReach =
  | { readonly kind: "reads" }
  | { readonly kind: "stops" }
  | { readonly kind: "crew" }
  | { readonly kind: "home" }
  | { readonly kind: "crewmates"; readonly handles: ReadonlyArray<string> }
  | { readonly kind: "job"; readonly handles: ReadonlyArray<string> }
  | { readonly kind: "tasks"; readonly taskIds: ReadonlyArray<string> }
  | { readonly kind: "claim"; readonly host: string }
  | { readonly kind: "tell"; readonly handles: ReadonlyArray<string> };

export function crewCommandReach(command: CrewCommand): CrewCommandReach {
  switch (command._tag) {
    case "orphanScan":
    case "deliverDraft":
    case "pieceDiff":
    case "landing":
      return { kind: "reads" };
    case "pause":
    case "stop":
    case "dropUpNext":
      return { kind: "stops" };
    case "start":
    case "startAgain":
    case "resume":
    case "passStop":
    case "finish":
    case "briefSave":
    case "thawHost":
    case "removeCrew":
      return { kind: "crew" };
    case "apply":
      return { kind: "home" };
    case "rebuildCopy":
    case "operationContinue":
    case "operationDiscard":
    case "useCrewCopy":
    case "message":
    case "answer":
    case "showOnDev":
    case "startFresh":
    case "memoryEdit":
    case "memoryRemove":
    case "forgetMemory":
    case "removeCrewmate":
    case "copyDrop":
    case "appRun":
    case "appStop":
      return { kind: "crewmates", handles: [command.handle] };
    case "taskCreate":
      return { kind: "crewmates", handles: [command.owner] };
    case "adopt":
      return { kind: "crewmates", handles: [command.branch.replace(/^crew\//u, "")] };
    case "jobSave":
      return { kind: "job", handles: [command.handle] };
    case "continueOn":
      return {
        kind: "job",
        handles: [command.handle, ...(command.alongside ?? []).map((move) => move.handle)],
      };
    case "taskEdit":
    case "discard":
    case "markFresh":
    case "taskRetry":
    case "taskAfresh":
    case "review":
    case "land":
    case "landNow":
    case "askResolve":
    case "askFix":
      return { kind: "tasks", taskIds: [command.taskId] };
    case "planAccept":
    case "planDiscard":
      return { kind: "tasks", taskIds: command.taskIds };
    case "claimGrant":
    case "claimDeny":
    case "claimRelease":
      return { kind: "claim", host: command.host };
    case "tell":
      return { kind: "tell", handles: command.mentions.map((mention) => mention.handle) };
  }
}

/**
 * The crew as a reach resolves against it — the engine's tables on the
 * server, the snapshot in a client — so both name the same logins.
 */
export interface CrewLoginRoster {
  /** Every crewmate, the lead's kind included, with the login it runs on. */
  readonly crewmates: ReadonlyArray<{
    readonly handle: string;
    readonly kind: CrewMemberKind;
    readonly login: string;
  }>;
  /** A task's crewmate. */
  readonly ownerOf: (taskId: string) => string | undefined;
  /** The crewmate a dev service's Show-on-dev claim names. */
  readonly claimOf: (host: string) => string | undefined;
  /** The crew home's crewmates and the login each would run on, for `home` and `job`. */
  readonly home?: ReadonlyArray<{ readonly handle: string; readonly login: string }>;
}

/** The logins `reach` reaches, each once, the crew's order first. */
export function crewReachLogins(
  reach: CrewCommandReach,
  roster: CrewLoginRoster,
): ReadonlyArray<string> {
  const loginOf = (handle: string | undefined) =>
    roster.crewmates.find((mate) => mate.handle === handle)?.login;
  const homeLoginOf = (handle: string) =>
    roster.home?.find((mate) => mate.handle === handle)?.login;
  const logins = (candidates: ReadonlyArray<string | undefined>): ReadonlyArray<string> => [
    ...new Set(candidates.filter((login): login is string => login !== undefined)),
  ];
  const every = roster.crewmates.map((mate) => mate.login);
  switch (reach.kind) {
    case "reads":
    case "stops":
      return [];
    case "crew":
      return logins(every);
    case "home":
      return logins([...every, ...(roster.home ?? []).map((mate) => mate.login)]);
    case "crewmates":
      return logins(reach.handles.map(loginOf));
    case "job":
      return logins(reach.handles.flatMap((handle) => [loginOf(handle), homeLoginOf(handle)]));
    case "tasks":
      return logins(reach.taskIds.map((taskId) => loginOf(roster.ownerOf(taskId))));
    case "claim":
      return logins([loginOf(roster.claimOf(reach.host))]);
    case "tell": {
      const lead = roster.crewmates.find((mate) => mate.kind === "lead");
      return lead === undefined ? logins(reach.handles.map(loginOf)) : [lead.login];
    }
  }
}

/**
 * A file of the crew home, relative to it: `crew.yaml`, `brief.md` or
 * `jobs/<handle>.md`; and `crewmates.yaml`, the Mate's one record of each crewmate, which every
 * crew's home reads beside its own — nothing else is readable or writable through the files RPCs,
 * so no path can leave the home.
 */
export const CREW_FILE_PATH_PATTERN = new RegExp(
  `^(?:crewmates\\.yaml|crew\\.yaml|brief\\.md|jobs/${CREW_HANDLE_PATTERN.source.slice(1, -1)}\\.md)$`,
);
export const CrewFilePath = Schema.String.check(Schema.isPattern(CREW_FILE_PATH_PATTERN));
export type CrewFilePath = typeof CrewFilePath.Type;

/**
 * The crew home's files (`zerops.crew.files.get` returns every one present;
 * `zerops.crew.files.put` writes the ones listed and leaves the rest).
 */
export const CrewFiles = Schema.Struct({
  /** The crew whose home they are. */
  crewId: CrewId,
  files: Schema.Array(Schema.Struct({ path: CrewFilePath, content: Schema.String })),
});
export type CrewFiles = typeof CrewFiles.Type;

/**
 * `zerops.crew.files.put`'s input: the files, and the crew whose home they are. Without a crew,
 * they make a new crew, which the Mate names: an id is never used twice, as a removed crew's
 * record stays under its id.
 */
export const CrewFilesPut = Schema.Struct({
  crewId: Schema.optionalKey(CrewId),
  files: CrewFiles.fields.files,
  /**
   * What the Mate does with the files once written, in the same request (`capabilities.crewCreate`):
   * these presses in order, as one job of the Mate's that a closed tab does not cut (Apply for a new
   * crew; `briefSave` then `start` for a saved goal). The first refused ends it and fails the put
   * with that refusal; a new crew whose first press was refused goes with its home. Absent: files
   * only.
   */
  presses: Schema.optionalKey(Schema.Array(CrewCommand)),
});
export type CrewFilesPut = typeof CrewFilesPut.Type;

/** What `zerops.crew.files.put` wrote: the crew's id, the Mate's own name for a new crew. */
export const CrewFilesSaved = Schema.Struct({ crewId: CrewId });
export type CrewFilesSaved = typeof CrewFilesSaved.Type;

/**
 * `zerops.crew.files.put`'s answer: the crew it wrote (`CrewFilesSaved`), or nothing from a Mate
 * from before it named new crews.
 */
export const CrewFilesPutAnswer = Schema.Union([CrewFilesSaved, Schema.Void]);
export type CrewFilesPutAnswer = typeof CrewFilesPutAnswer.Type;

/** One hunk of a file's change: git's `@@` header and its lines, each led by " ", "+", "-" or "\\". */
export const CrewDiffHunk = Schema.Struct({
  header: Schema.String,
  oldStart: NonNegativeInt,
  newStart: NonNegativeInt,
  lines: Schema.Array(Schema.String),
});
export type CrewDiffHunk = typeof CrewDiffHunk.Type;

/** One file a piece changes. `oldPath` names a renamed file's old path, else `null`. */
export const CrewDiffFile = Schema.Struct({
  path: Schema.String,
  oldPath: Schema.NullOr(Schema.String),
  status: Schema.Literals(["added", "modified", "deleted", "renamed"]),
  /** A binary file: no hunks. */
  binary: Schema.Boolean,
  insertions: NonNegativeInt,
  deletions: NonNegativeInt,
  hunks: Schema.Array(CrewDiffHunk),
});
export type CrewDiffFile = typeof CrewDiffFile.Type;

/**
 * A builder's piece as it changes your tree: its copy's branch against the tree it goes into.
 * Bounded: `truncated` says files past the read's limit were left out.
 */
export const CrewPieceDiff = Schema.Struct({
  files: Schema.Array(CrewDiffFile),
  truncated: Schema.Boolean,
});
export type CrewPieceDiff = typeof CrewPieceDiff.Type;

/** A `crew/*` branch on a dev service that no crewmate owns (CONCEPT §3.1 *Adopt*). */
export const CrewOrphan = Schema.Struct({
  host: TrimmedNonEmptyString,
  branch: TrimmedNonEmptyString,
  /** Its commits your tree does not have. */
  ahead: NonNegativeInt,
});
export type CrewOrphan = typeof CrewOrphan.Type;

const CrewDeliveryTarget = Schema.Struct({
  ...hostRef,
  branch: TrimmedNonEmptyString,
  head: TrimmedNonEmptyString,
  pieces: Schema.NonEmptyArray(
    Schema.Struct({ title: Schema.String, commit: TrimmedNonEmptyString }),
  ),
});

/**
 * What a command answers beyond the next snapshot. Only three commands need a
 * reply, each carrying facts the snapshot cannot: it is read from SQLite, and
 * these are read over ssh. The client-runtime composes the drafts from them.
 */
export const CrewCommandResult = Schema.TaggedUnion({
  done: {},
  /** Accepted work pinned to each integration tree, and other edits to confirm. */
  deliverDraft: {
    dirtyPaths: Schema.Array(Schema.String),
    targets: Schema.optionalKey(Schema.NonEmptyArray(CrewDeliveryTarget)),
  },
  orphans: { orphans: Schema.Array(CrewOrphan) },
  /** `pieceDiff`: the piece's change, file by file. */
  pieceDiff: {
    taskId: CrewTaskId,
    /** The version the change is, 0 for a piece with none yet; absent from an older server. */
    version: Schema.optionalKey(NonNegativeInt),
    diff: CrewPieceDiff,
  },
});
export type CrewCommandResult = typeof CrewCommandResult.Type;

/**
 * Why the engine refused a command or a files request. The words for each are
 * `crewRefusalSentence` in the client-runtime phrases; `detail` names the
 * specifics (a file, a handle, admission's own reason).
 */
export const CrewRefusalReason = Schema.Literals([
  /** Crew mode is off here (not a Zerops Mate, or the switch is off). */
  "unavailable",
  /** Nothing is applied yet. */
  "no-crew",
  /** The crew home fails validation (PRD §5.1); `detail` names the rule. */
  "invalid-definition",
  "copy-refused",
  "handle-taken",
  "no-free-disk",
  /** A writer on a service with a database declares neither `env:` nor `database: shared`. */
  "database-undeclared",
  /** *Tell the crew* without a lead and without a mention (PRD §5.3). */
  "no-mention",
  "unknown-crewmate",
  "unknown-task",
  /** The task, run or claim is not in a state the command applies to. */
  "wrong-state",
  /**
   * A start in no Draft would land on a builder's dev service that is off main (its snapshot's
   * `landing.refusal`); `detail` says which and where, and the Mate is asked to move it.
   */
  "off-main",
  /** Admission refused the turn (D6: not this login's signer, or not an active member). */
  "not-allowed",
  /** `removeCrewmate` on a copy with unlanded commits, without `discardUnlanded`. */
  "unlanded-commits",
  /** `jobSave` with a changed login and an `apply` other than `fresh`. */
  "login-needs-fresh",
  /** The crew home could not be read or written. */
  "io",
]);
export type CrewRefusalReason = typeof CrewRefusalReason.Type;

/** The one thing a refusal turned on, where its reason covers several. */
export const CrewRefusalAbout = Schema.Struct({
  what: forwardCompatibleLiterals([
    /** What a crewmate's saved setup changed (`login-needs-fresh`). */
    "login",
    "kind",
    "service",
    /** Why a start found the crew or its Draft not ready (`wrong-state`). */
    "at-work",
    "copies",
    "draft-closed",
    "draft-repositories",
    "drafts-unread",
  ]),
  /** The crewmate's name, where it is one's. */
  crewmate: Schema.optionalKey(Schema.String),
});
export type CrewRefusalAbout = typeof CrewRefusalAbout.Type;

/** Why the crew a Take named did not take its task, kept with the task's brief in the Mate's chat. */
export const CrewTakeRefused = Schema.Struct({
  crewId: Schema.optionalKey(Schema.String),
  /** The crew's name; absent: its home could not be read. */
  crew: Schema.optionalKey(Schema.String),
  reason: forwardCompatibleLiterals(CrewRefusalReason.literals),
  about: Schema.optionalKey(CrewRefusalAbout),
});
export type CrewTakeRefused = typeof CrewTakeRefused.Type;

/** What a removal would delete with one builder's copy, for the question that names it. */
export const CrewCopyHolds = Schema.Struct({
  handle: CrewHandle,
  /** Files saved nowhere else, git-ignored ones included; `null`: they couldn't be read. */
  files: Schema.NullOr(Schema.Array(Schema.String)),
  /** It also has commits not landed. */
  unlanded: Schema.optionalKey(Schema.Literal(true)),
});
export type CrewCopyHolds = typeof CrewCopyHolds.Type;

export class CrewCommandError extends Schema.TaggedError<CrewCommandError>()("CrewCommandError", {
  reason: CrewRefusalReason,
  detail: Schema.NullOr(Schema.String),
  about: Schema.optionalKey(CrewRefusalAbout),
  /** On a removal's `unlanded-commits`: the copies whose files nobody was asked about. */
  copies: Schema.optionalKey(Schema.Array(CrewCopyHolds)),
}) {
  override get message(): string {
    return this.detail === null
      ? `Crew command refused (${this.reason})`
      : `Crew command refused (${this.reason}): ${this.detail}`;
  }
}
