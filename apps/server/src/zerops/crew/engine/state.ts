/**
 * One crew's state on the Mate engine (a Mate has several, each its own owner), folded from its own events
 * (`evolve.ts`), read by `decide.ts` and drawn by `project.ts`. Plain data, JSON all the way down:
 * the actor keeps it in memory and rebuilds it from the log.
 *
 * Each crewmate is an agent with exactly one conversation; a rotation is a new session in it, so
 * a member carries its conversation id and its current session, never a list of threads.
 *
 * @module crew/engine/state
 */
import {
  CREW_FINISHED_TASK_STATES,
  CREW_NO_CODE_TASK_STATES,
  crewIdOfOwner,
  type ChatAttachment,
  ConversationId,
  type CrewApplyChoice,
  type CrewCard,
  type CrewCheckState,
  type CrewClaimState,
  type CrewCommand,
  type CrewMemberKind,
  type CrewReview,
  type CrewRunOptions,
  type CrewRunReason,
  type CrewRunState,
  type CrewServed,
  type CrewSessionReason,
  type CrewTaskSource,
  type CrewTaskState,
  type EffectId,
  type Principal,
  type RunId,
} from "@t3tools/contracts";
import type { CrewDefinition } from "@t3tools/shared/crewHome";

import { livePhase, openPhase, runPhase } from "./runPhase.ts";
import type { CrewSeat } from "../crewLanes.ts";
import {
  NO_REPORT,
  PERSON_STOPPED,
  CHECKED_STATES,
  builtPieceReview,
  type LinkedReviews,
  type TaskCounters,
} from "../crewMachines.ts";
import type {
  TaskProgressPayload,
  CrewEffectPayload,
  CrewPieceHead,
  DeliverCommand,
} from "./command.ts";
import type { DevServerShape } from "../crewShowOnDev.ts";
import type { PromptVersions } from "../crewVersions.ts";
import type { RotationReason } from "../rotationDecision.ts";

/** The login a crewmate runs on when the crew home names none. */
export const DEFAULT_CREW_LOGIN = "claudeAgent";

/** Why a crew turn exists: the card or message a delivery carried. */
export type DeliveryPurpose =
  | "task"
  | "message"
  | "continue"
  | "rework"
  | "nudge"
  | "answer"
  | "lead-wake"
  | "lead-message"
  | "claim-start"
  | "claim-release";

/** A run in a crewmate's (or the Mate's) conversation, as the crew observed it. */
export interface ActiveRun {
  readonly runId: RunId;
  readonly principal: Principal;
  /** The crew delivery that queued it; `null` for a run the crew did not send (the agent's own). */
  readonly delivery: EffectId | null;
  readonly taskId: string | null;
  readonly purpose: DeliveryPurpose | "self";
  /** Admission let it run. */
  readonly admitted: boolean;
  /** Its message reached the agent (`RunStarted`). */
  readonly reached: boolean;
  /** The person stopped its run while it ran: nothing sends it again but their own press. */
  readonly stopped?: true;
  /** Its crewmate moved to another account while it ran: stopped here, it goes again there. */
  readonly moves?: true;
  readonly since: number;
}

/** The one session a crewmate's conversation runs on now. */
export interface SessionRecord {
  /** Sessions its conversation has opened; the first is 1. */
  readonly count: number;
  /** Why the current one opened; `null` for the first. */
  readonly lastReason: CrewSessionReason | null;
  /**
   * The prompt versions it runs: its first turn's, or for a new crewmate's first session those
   * of the Apply that added it; `null` otherwise before its first turn.
   */
  readonly running: PromptVersions | null;
  /** Whose work it serves (its first turn's starter); `null` before its first turn. */
  readonly principal: string | null;
  /** The login it started on. */
  readonly login: string;
  readonly compactions: number;
  readonly startedAt: number;
  /**
   * The session's cumulative cost last counted (a driver reports a session's total, not a turn's);
   * `null` once a turn of it ended uncosted, so its history is unknown. Absent, `0`.
   */
  readonly costKept?: number | null;
}

/**
 * Where a writer's copy stands. A dev service's writer has its copy from Apply on. A pool writer
 * holds its copy only while its crew works (`copyNeeded`): `unheld` it has none, the next run's
 * start or a piece of its own asks for one (`creating`); once nothing needs it, it is given back
 * (`releasing`) through the path removal takes, and stands `unheld` again, or `kept` where its
 * work may not be dropped, until it works again or the Mate restarts. One whose pool has no free
 * copy is `waiting`: it holds none, its pieces stay queued, and it asks again once a copy may be
 * free (`RoomMade`), at a restart, a run's start or *Try again*.
 */
type LaneState =
  | "unheld"
  | "waiting"
  | "creating"
  | "setting-up"
  | "ready"
  | "releasing"
  | "kept"
  | "failed"
  | "missing";

/** A writer's copy of the code: its lane, `.crew/<crew>-<handle>` on its dev service or lease. */
export interface LaneRecord {
  readonly retained?: {
    readonly ref: EffectId;
    readonly host: string;
    readonly leaseId: string;
    readonly run: string;
  } | null;
  readonly state: LaneState;
  /** The setup command while `setting-up`; the reason while `failed`; who has the copies while `waiting`. */
  readonly detail: string | null;
  /** When making it started: Apply, or *Rebuild copy*; a pool copy from asking for its lease. */
  readonly startedAt?: number;
  /** When it stood, made; absent until then, and on a copy that failed. */
  readonly stoodAt?: number;
  /** Against your tree, as its last git effect read it. */
  readonly stats: {
    readonly ahead: number;
    readonly insertions: number;
    readonly deletions: number;
    readonly dirty: boolean;
  } | null;
}

export interface MemberRecord {
  readonly handle: string;
  readonly kind: CrewMemberKind;
  readonly displayName: string;
  readonly tint: string | null;
  readonly login: string;
  readonly model: string | null;
  readonly effort: string | null;
  /**
   * The dev service or leased alias its copy lives on; `null` for a read-only crewmate, and for a
   * pool writer that holds no copy.
   */
  readonly host: string | null;
  readonly pool: string | null;
  readonly leaseId: string | null;
  /**
   * A pool writer's own container, by its private hostname: where its app answers inside the
   * project, for the browser. Null on a dev service, and until its lease is held.
   */
  readonly container: string | null;
  readonly check: string | null;
  readonly setup: string | null;
  readonly runCommand: string | null;
  readonly restartAfterMerge: boolean;
  readonly rotateAfter: number;
  readonly crewPort: number | null;
  readonly jobFirstLine: string;
  /** Its one conversation, named by the crew: `crew-<crew>-<handle>-<n>`. */
  readonly conversationId: ConversationId;
  readonly jobVersion: number;
  readonly session: SessionRecord;
  /** How the save that left its prompt pending applies. */
  readonly apply: CrewApplyChoice | null;
  /**
   * A rotation owed between turns: a press or a save that found it busy, and whom it acts for (the
   * person who pressed or saved, or the run's starter), as it would have at once.
   */
  readonly rotateWhenFree: {
    readonly reason: RotationReason;
    readonly as: Principal;
  } | null;
  /** The run its conversation runs now. */
  readonly active: ActiveRun | null;
  /** Why the run its task stood on ended, and when; `null` while one runs. */
  readonly lastEnd: { readonly at: number; readonly completed: boolean } | null;
  /**
   * Its open task goes on with these words: as `as` (a save applied at once), or, `as` `null`,
   * as the run's starter once a run is running (a pause, a restart, a task stopped mid-way).
   */
  readonly carryOn: { readonly why: string; readonly as: Principal | null } | null;
  /** The agent's last message in its latest run: a lead's reply is a question's answer. */
  readonly lastNote: { readonly runId: RunId; readonly text: string } | null;
  /**
   * The last words, on one line, of the last turn of it that ended with any, and when it ended.
   * They stay while its next turn runs: `lastNote` is of the turn running now.
   */
  readonly lastSaid?: { readonly words: string; readonly at: number } | null;
  readonly lane: LaneRecord | null;
  readonly app: "running" | "stopped";
  /** Why its app's last start failed, in plain words (`port 3001 is busy`); none while it runs. */
  readonly appFailure?: string | null;
  /** Its copy did not start on dev at its last Show on dev: where and why; none since. */
  readonly showFailure?: { readonly host: string; readonly reason: string } | null;
  /** Its last ask to show its copy on dev lapsed unanswered: where and when; none since. */
  readonly claimLapsed?: { readonly host: string; readonly at: number } | null;
  /**
   * Others' pieces that landed in the code its open piece goes into while it was not in a turn:
   * that piece's next turn tells it, as its copy takes them in once it reports done or asks.
   */
  readonly landedMeanwhile: ReadonlyArray<LandedMeanwhile>;
  /**
   * The crew's own words for it that came while the crew held it (`crewHolds`): no turn of their
   * own, they go with its next turn.
   */
  readonly kept?: ReadonlyArray<KeptWords>;
}

/**
 * Words kept for a crewmate's next turn, and the piece they are for (`null`: none): the crew's a
 * hold kept, or those of a turn that was refused or stopped before its agent read it (`keepSaid`).
 */
export interface KeptWords {
  readonly taskId: string | null;
  readonly text: string;
  readonly attachments?: ReadonlyArray<ChatAttachment>;
  /**
   * A person's own words, or an order of the run's: its goal, or where it lands. The run's Stop or
   * a new goal ends an order. None: the crew's words.
   */
  readonly said?: "person" | "goal" | "lands";
  /** Of a card that brought somebody's words: those alone, as the card shows them. */
  readonly wrote?: CrewCard["said"];
}

/** Another crewmate's piece that landed under a piece already under way. */
export interface LandedMeanwhile {
  /** The piece under way that is told. */
  readonly taskId: string;
  readonly handle: string;
  readonly number: number;
  readonly title: string;
}

type TaskWaitOn = "conflict" | "check-failed" | "review" | "your-tree" | "triage";

/** The login and model a crewmate's agent refused a turn on (`null`: the login's default model). */
export interface TaskRefusedOn {
  readonly login: string;
  readonly model: string | null;
}

interface TaskWait {
  readonly on: TaskWaitOn;
  readonly reason: string | null;
  readonly paths: ReadonlyArray<string>;
  /** A task stopped because its crewmate's agent refused its turns: what it ran on then. */
  readonly refusedOn?: TaskRefusedOn;
}

interface TaskReport {
  readonly status: "done" | "blocked" | "progress";
  readonly summary: string;
  readonly question: string | null;
  /** The answers its question offers to pick from; absent where it offers none. */
  readonly choices?: ReadonlyArray<string>;
  /**
   * Its question went to the Mate, who alone can give what it needs (a file or a tool closed
   * to it, or what its copy lacks): nobody else is asked, and its piece waits for the Mate. Absent: the lead's, then
   * the person's.
   */
  readonly needs?: "mate";
  /** The pictures it shows: whoever reviews, judges or answers it gets them with its words. */
  readonly pictures?: ReadonlyArray<ChatAttachment>;
}

/** The last question asked on a piece, as the person answered it, and when. */
interface AnsweredQuestion {
  readonly question: string;
  readonly answer: string;
  readonly at: number;
}

/**
 * A builder's work as the engine last committed it: what a diff shows, a verdict and a Land name.
 * `number` counts the versions of the piece; `tip` is `null` for a piece that changes no files.
 */
export interface PieceVersion {
  readonly number: number;
  readonly tip: string | null;
  readonly attempt: number;
}

/** What a verdict keeps beside its words: the version it judged, and what it left for later. */
export interface Judged {
  readonly version?: number;
  /** That version's commit: what changed since is read from it. */
  readonly tip?: string;
  /** What is still off and can wait, by every verdict of the same judge on the piece so far. */
  readonly later?: ReadonlyArray<string>;
}

/** How long a piece was with whom, in milliseconds, and how often it came to its review. */
export interface PieceTime {
  /** With its builder, before any review sent it back. */
  readonly building: number;
  /** With its builder again, for what a review sent back. */
  readonly again: number;
  /** Built, waiting for its check or its verdict. */
  readonly waiting: number;
  readonly rounds: number;
}

/** A person's Land that waits to go in, and the version of the piece it was pressed on. */
export interface PressedLand {
  readonly as: Principal;
  readonly version: number;
}

export interface TaskRecord {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly owner: string;
  readonly state: CrewTaskState;
  readonly source: CrewTaskSource;
  /** The Zerops user whose press or message created it; `null` for the lead's own. */
  readonly createdBy: string | null;
  readonly askedBy?: string | null;
  readonly createdAt: number;
  /** Its last move of state. */
  readonly updatedAt: number;
  readonly dependsOn: ReadonlyArray<string>;
  readonly fresh: boolean;
  readonly card: {
    readonly brief: string;
    readonly doneWhen: string;
    readonly note: string | null;
  };
  /** The counters `taskTransition` owns, as it last left them. */
  readonly counters: TaskCounters;
  /** No attempt started yet (it never left `queued` or `proposed`). */
  readonly started: boolean;
  readonly wait: TaskWait | null;
  readonly report: TaskReport | null;
  /** When its crewmate asked its open question. */
  readonly askedAt: number | null;
  /** The last question the person answered on it. */
  readonly answered?: AnsweredQuestion;
  /** When the person accepted it into the plan; absent for a piece never proposed. */
  readonly acceptedAt?: number;
  /** Its work as last committed; absent before its crewmate's first turn ended. */
  readonly version?: PieceVersion;
  /** The verdict on it, and the version that verdict judged: an accept holds only for that one. */
  readonly review: (CrewReview & { readonly version?: number }) | null;
  /**
   * The last verdict given on it. Its builder's next report takes `review` off, and this stays: the
   * version it was on, and what was left for later. Absent before the first, `null` started afresh.
   */
  readonly judged?: (CrewReview & Judged) | null;
  /** The task this reader's task reviews: the lead's plan names it. */
  readonly reviews?: string;
  /** This reader's verdict on the task it reviews, and the version of that task it judged. */
  readonly verdict?: {
    readonly verdict: CrewReview["verdict"];
    readonly note: string;
    readonly at?: number;
  } & Judged;
  /**
   * The version of the task it reviews this reader was last asked about: its review opens again
   * once that task is at another one (`reviewOwed`).
   */
  readonly judges?: number;
  /** Its last check of its version: the tail of the command's output (empty while running). */
  readonly check: {
    readonly state: CrewCheckState;
    readonly output: string;
  } | null;
  readonly landedCommit: string | null;
  /**
   * The dev service whose tree took its landing, as it landed: what the run finishes and reads as
   * shipped there, wherever its crewmate is since. Null until it lands, or when it landed nothing.
   */
  readonly landedHost: string | null;
  readonly landedAt: number | null;
  /**
   * Whether its landing went out: its patch is on a branch of the copy's origin, as the Mate last
   * read it (`CrewReads.shipped`), for the landing commit it read, and the branch that holds it
   * (`on`) where it went out. Absent: never read.
   */
  readonly shipRead?: { readonly commit: string; readonly shipped: boolean; readonly on?: string };
  /** The files of the message that opened it: every turn that tells it its task card carries them. */
  readonly attachments?: ReadonlyArray<ChatAttachment>;
  /** The press of the message that opened it, by its page's own name. */
  readonly pressId?: string;
  /** Admission refused to start it, in admission's words. */
  readonly cantStart: { readonly text: string; readonly at: number } | null;
  /** Standing `working` with no turn running: since when, and why its last turn ended. */
  readonly midway: {
    readonly since: number;
    readonly why: string | null;
    /** How the attempt ended (`no-report`, `run-paused`, …); absent when it did not end. */
    readonly ending?: string;
  } | null;
  /** Where its time went, kept by `evolve` as the task moves; absent before its first move. */
  readonly took?: PieceTime;
  /** Each attempt's row, oldest first: kept by `evolve` as the task moves. */
  readonly attemptRows?: ReadonlyArray<AttemptRow>;
  /** Its first turn is being prepared: the copy reset, the card on its way. */
  readonly starting: {
    readonly principal: Principal;
    readonly ownCall: boolean;
    /** What the message that opened it carried: its first turn takes them. */
    readonly attachments?: ReadonlyArray<ChatAttachment>;
  } | null;
  /**
   * Lands once ready, as its presser: *Land now*, or *Land* on a task that waited for its Draft or
   * whose tree moved. It holds for the version the person pressed it on (`landsAs`).
   */
  readonly pressedLand?: PressedLand | null;
  /**
   * Taken out of the plan while its crewmate was at work: its turn is stopped, and it is discarded
   * once its crewmate is free (`advanceMember`).
   */
  readonly leaving?: boolean;
  /** Put down by its run's stop before it started: nobody took it off the plan, so it still counts. */
  readonly leftByStop?: boolean;
  /** What its crewmate told the lead ahead of its report: how many times, and what the lead has not heard. */
  readonly tells?: { readonly count: number; readonly unheard: ReadonlyArray<string> };
  /** The attempt its run's one nudge went to. */
  readonly nudgedAttempt: number | null;
  /**
   * The attempt whose app the crew ran, or asked its builder to run, for a reader's review;
   * `null` once that review opened again, whose app it sees to anew.
   */
  readonly appAskedAttempt?: number | null;
  /** The attempt whose landing already took its one retry after a missing object. */
  readonly landRetriedAttempt: number | null;
  /** A turn end waits for its checkpoint before the task moves. */
  readonly checkpointing: boolean;
  /**
   * The attempt whose builder asked for the code landed meanwhile (`crew_take_landed`): its merge
   * sends it back to work, not to its check. `null` once that merge settled or it reported done.
   */
  readonly takeLanded?: number | null;
  /** The crew run it was created in. */
  readonly runId: string | null;
  /**
   * The branch its copy is cut from, merges in and lands into (`baseOf`, at its start): its run's
   * Draft, or the branch its run lands on; `null` (or absent) for your tree as it stands.
   */
  readonly base?: string | null;
  /**
   * The Mate's main conversation, for a piece the person's message opened in a builder's own
   * conversation while no run was on: once it lands, that conversation opens its Draft.
   */
  readonly handTo?: ConversationId;
  /** The turns its attempt was sent so far, for its WIP commits' subjects. */
  readonly turns?: { readonly attempt: number; readonly count: number };
}

/** One attempt at a task: how and when it ended (open while `endedAt` is `null`), what it cost. */
export interface AttemptRow {
  readonly attempt: number;
  /** When the attempt started: the step that opened it. */
  readonly startedAt: number;
  readonly ending: string | null;
  readonly endingDetail: string | null;
  readonly costUsd: number;
  readonly endedAt: number | null;
}

/**
 * A task's attempt rows after a change: a row for the attempt it started, closed when a turn left
 * it mid-way with an ending, open again when it goes on.
 *
 * A patch from a log written before rows kept their start (crew state 15) carries rows without
 * one: each takes the start this fold gave its attempt when the step that opened it was folded. A
 * row whose attempt the fold never opened counts as absent.
 */
export const attemptRowsOf = (before: TaskRecord | undefined, after: TaskRecord): TaskRecord => {
  if (!after.started || after.counters.attempt === 0) return after;
  let rows = (after.attemptRows ?? []).flatMap((row) => {
    if (Number.isFinite(row.startedAt)) return [row];
    const opened = before?.attemptRows?.find((kept) => kept.attempt === row.attempt);
    return opened === undefined ? [] : [{ ...row, startedAt: opened.startedAt }];
  });
  const attempt = after.counters.attempt;
  if (!rows.some((row) => row.attempt === attempt)) {
    rows.push({
      attempt,
      startedAt: after.updatedAt,
      ending: null,
      endingDetail: null,
      costUsd: 0,
      endedAt: null,
    });
  }
  const at = rows.findIndex((row) => row.attempt === attempt);
  const row = rows[at]!;
  const midway = after.midway;
  if (midway?.ending !== undefined && row.endedAt === null && midway !== before?.midway) {
    rows[at] = { ...row, ending: midway.ending, endingDetail: midway.why, endedAt: midway.since };
  } else if (midway === null && before?.midway != null && row.endedAt !== null) {
    rows[at] = { ...row, ending: null, endingDetail: null, endedAt: null };
  }
  rows = rows.toSorted((a, b) => a.attempt - b.attempt);
  return { ...after, attemptRows: rows };
};

const WITH_BUILDER: ReadonlySet<CrewTaskState> = new Set(["working", "rework"]);
const WITH_JUDGES: ReadonlySet<CrewTaskState> = new Set(["merging", "checking", "review"]);

/** Where a piece's time went once it moved on to `to`: the state it leaves had it since its last move. */
export const tookOf = (
  before: TaskRecord,
  to: CrewTaskState,
  at: number,
): Pick<TaskRecord, "took"> => {
  const took = before.took ?? { building: 0, again: 0, waiting: 0, rounds: 0 };
  const spent = Math.max(0, at - before.updatedAt);
  const part = WITH_BUILDER.has(before.state)
    ? before.judged?.verdict === "reject"
      ? "again"
      : "building"
    : WITH_JUDGES.has(before.state)
      ? "waiting"
      : undefined;
  return {
    took: {
      ...took,
      ...(part === undefined ? {} : { [part]: took[part] + spent }),
      rounds: took.rounds + (to === "review" ? 1 : 0),
    },
  };
};

/** The number of the turn a task's attempt is in: 1 before any was counted. */
export const turnOf = (task: TaskRecord): number =>
  task.turns?.attempt === task.counters.attempt ? task.turns.count : 1;

export interface RunRecord {
  readonly id: string;
  readonly state: CrewRunState;
  readonly reason: CrewRunReason | null;
  readonly reasonDetail: string | null;
  readonly startedBy: string;
  readonly askedBy?: string | null;
  readonly startedAt: number;
  readonly options: CrewRunOptions;
  /**
   * `true`: the pieces its lead plans wait for the person's Accept, as its crew said when it started
   * (`CrewDefinition.leadAsksFirst`); absent: they start as planned. An edit of the crew's setting
   * reaches the next run.
   */
  readonly leadAsksFirst?: true;
  readonly spentUsd: number;
  /** The time the crew worked and the run kept; `since` counts on while a crew turn runs. */
  readonly keptMs: number;
  readonly since: number | null;
  /** When it last paused, while it is paused; `null` (or absent) otherwise. */
  readonly pausedAt?: number | null;
  /**
   * The logins the person let go past its usage stop (*Keep going* on a login's row): their
   * crewmates work on up to their plans' own limits for the rest of the run. Absent: none.
   */
  readonly pastStop?: ReadonlyArray<string>;
  /** The lead's wakes since a piece was last done, a person last spoke to it, or it was resumed. */
  readonly leadWakes: number;
  /**
   * What it works on where it was given no task of its own and carries out what the lead planned
   * with no run on: that plan's pieces. Absent for any other run, whose task is the brief's.
   */
  readonly title?: string;
  /** The crew-run card whose press started it; absent for any other run. */
  readonly ask?: string;
  /**
   * The conversation that card stands in: the run reports to it once when it ends. `task`: the
   * Board task whose chapter the card stands in, which HQ is told the run's progress on.
   * `itemId`: the conversation's item it was started at, where a run with no card stands.
   */
  readonly from?: {
    readonly conversationId: ConversationId;
    readonly task?: string;
    /** HQ's number of the take `task`'s brief came with, which each word on the task names. */
    readonly take?: number;
    /** The item its card stands in: its conversation keeps it in view while the run lives. */
    readonly item?: string;
    readonly itemId?: string;
  };
  /** HQ ended the take of its Board task: the ended run tells HQ no more progress on it. */
  readonly takeEnded?: true;
  /**
   * The open Draft it works in, by HQ's keys, and the Draft's head as the crew last put it: where
   * the run started, then each head the crew handed there.
   */
  readonly draft?: {
    readonly number: number;
    readonly branch: string;
    readonly head: string;
    /** The run's landings the crew handed to the Draft; absent until the first. */
    readonly handed?: ReadonlyArray<string>;
  };
  /**
   * A run in no Draft: the dev services its builders land into, each with the branch it had
   * checked out as the run started; absent in a Draft, or with no builder on a dev service.
   */
  readonly lands?: ReadonlyArray<{ readonly host: string; readonly branch: string | null }>;
  /**
   * A run in no Draft: its branch of its own (`shipBranchOf`) as the crew last put it, and the
   * run's landings on pool trees it holds. Its builders' pool trees meet there as the run goes, and
   * its finish ships from there; absent until a landing first went there.
   */
  readonly branch?: {
    readonly name: string;
    readonly head: string;
    readonly handed: ReadonlyArray<string>;
  };
  /** Its finish waits for these hosts' verified heads to be in the Draft's branch. */
  readonly handBack?: {
    readonly hosts: ReadonlyArray<string>;
    readonly integrations: ReadonlyArray<CrewPieceHead>;
  } | null;
  /**
   * The run its latest report queued in the conversation it reports to: there the Mate ships what
   * the run landed, and may move the dev services it landed on (`handOver`). Absent before a report
   * went, and for a run that reports nowhere.
   */
  readonly reportOwed?: {
    readonly to: ConversationId;
    readonly sent: { readonly text: string; readonly card: CrewCard };
    readonly principal: Principal;
    readonly deadline: number;
    readonly copies: readonly {
      readonly ref: string;
      readonly handle: string;
      readonly name: string;
      readonly answer?: string;
    }[];
  } | null;
  readonly reported?: { readonly conversationId: ConversationId; readonly runId: RunId };
  /**
   * Its lead's finish was refused because what the run landed is no longer where the crew put it
   * (`finishUnverifiable`): no finish can verify it, and stopping keeps and reports what landed.
   */
  readonly finishRefused?: true;
  /**
   * The pieces whose leftovers (`leftoversOf`) its lead was given once everything planned was in, each
   * with the wake that gave them: that wake sent again gives them again, and no other does.
   */
  readonly leftGiven?: Readonly<Record<string, string>>;
  /**
   * Its lead's words at its latest `crew_finish`: how the brief is met, or why nothing was needed.
   * Its report carries them to the person and the Mate. Absent for a run its lead never finished.
   */
  readonly summary?: string;
  /** Its crewmates' calls the gate refused, each once, at most `REFUSALS_KEPT`. */
  readonly refusals?: ReadonlyArray<CrewRefusal>;
}

/** A call the gate refused: its tool and the reason, never its input, which can hold a secret. */
export interface CrewRefusal {
  readonly handle: string;
  readonly tool: string;
  readonly said: string;
}

/** A report and the Mate's read stay readable however often a crewmate tries. */
export const REFUSALS_KEPT = 20;

/** A run's refusals as its report and the Mate read them, by the crewmates' names. */
export const refusalsOf = (state: CrewState, run: Pick<RunRecord, "refusals"> | null) =>
  (run?.refusals ?? []).map(({ handle, tool, said }) => ({
    who: state.members[handle]?.displayName ?? `@${handle}`,
    tool,
    said,
  }));

/** What a start tells the crew's lead: the task it plans, and the pictures its card names. */
export interface StartGoal {
  readonly handle: string;
  readonly text: string;
  readonly attachments?: ReadonlyArray<ChatAttachment>;
}

/** A run whose builders' trees are being brought to its Draft: it starts once each is there. */
export interface StartingRun {
  readonly run: RunRecord;
  /** The builder hosts not there yet. */
  readonly hosts: ReadonlyArray<string>;
  /** Who pressed Start: the run and the lead's first turn act as them. */
  readonly as: Principal;
  /** For a crew's first run: its lead, and the task it is told to plan as the run starts. */
  readonly goal: StartGoal | null;
  /**
   * Of `hosts`, the trees whose builder's copy holds work no Draft has: the start waits on the
   * Mate, asked to land or discard it, until its *startAgain* sends those trees to the code again.
   */
  readonly held?: ReadonlyArray<StartHeld>;
}

/** A tree a start waits on because work on it is in no Draft (`StartingRun.held`). */
export interface StartHeld {
  readonly host: string;
  /** The crewmate whose copy holds it. */
  readonly handle: string;
  /** What stands in the way, in the person's words. */
  readonly text: string;
}

/** A start that waits for the Mate's other crews: who gave it, when, and what it starts with. */
export interface UpNext {
  readonly askedBy?: string | null;
  readonly at: number;
  readonly as: Principal;
  readonly press: Extract<CrewCommand, { readonly _tag: "start" }>;
  /** The pictures its card names, kept as it was pressed. */
  readonly shown?: ReadonlyArray<ChatAttachment>;
}

/**
 * A start up next that could not start when its turn came, and was dropped: when, why, and where it
 * came from (the card pressed, its conversation and Board task), so that card says so in place until a
 * start is given again.
 */
export interface MissedTurn {
  readonly at: number;
  readonly why?: string;
  readonly ask?: string;
  readonly from?: Extract<CrewCommand, { readonly _tag: "start" }>["from"];
}

/**
 * A wake the lead was given, by its key; the lead's next run serves it: a piece to review, a
 * crewmate's question, a piece that stopped (`stopped`), one at work for hours (`long`), the run's
 * planned work all landed
 * (`finish`), the run with nothing planned and nothing under way (`plan`), or the run with pieces
 * not finished that nothing moves (`still`); the last three are about no task.
 */
export type LeadWake =
  | {
      readonly key: string;
      readonly kind: "review" | "question" | "stopped" | "long" | "told";
      readonly taskId: string;
    }
  | { readonly key: string; readonly kind: "finish" | "plan" | "still"; readonly taskId: null };

export interface LeadRecord {
  /** The engine's last wake of the lead; a person's Start or Resume clears it. */
  readonly lastWakeAt: number | null;
  /**
   * Reviews, questions, stops and moments of its run the lead was woken for (`wokenFor`); `"again"`
   * once that turn was cut or gave no verdict, so it is to be woken for it once more.
   */
  readonly woken: Readonly<Record<string, true | "again">>;
  /** The wake the lead's running (or next) turn serves. */
  readonly serving: LeadWake | null;
  /** Questions the lead passed on to the person. */
  readonly escalated: Readonly<Record<string, true>>;
  /** The lead's own questions for the person, by its handle. */
  readonly questions: Readonly<
    Record<
      string,
      { readonly text: string; readonly at: number; readonly choices?: ReadonlyArray<string> }
    >
  >;
  /** Who last spoke to the lead, for a plan made outside a run. */
  readonly spokenBy: string | null;
  /**
   * The person's answers to crewmates' questions during a run, which the lead's next turn carries:
   * the plan's owner knows each decision the person made beside it.
   */
  readonly heard: ReadonlyArray<HeardAnswer>;
  /** Where a run in no Draft lands, which the lead's next turn tells once; `null` once told. */
  readonly landsOn: string | null;
  /** Its last turn broke off: one more that does stops its run, as a builder's second stops its piece. */
  readonly broke?: boolean;
}

/** A crewmate's question on its piece, as the person answered it. */
export interface HeardAnswer {
  readonly handle: string;
  readonly number: number;
  readonly question: string;
  readonly answer: string;
}

export interface ClaimRecord {
  readonly state: CrewClaimState;
  readonly handle: string;
  readonly requestedAt: number;
  readonly requestId?: string;
  readonly refusal?: "missing-server" | "unreadable" | undefined;
  /** What the crewmate asked it for; `null` when the person's own *Show on dev* asked. */
  readonly reason: string | null;
  /** Allowed while the crewmate's turn ran: the claim turn goes out at its end. */
  readonly grantWaiting: boolean;
  /** The declared dev server the claim stands the copy in for, as the grant read it. */
  readonly devServer: DevServerShape | null;
  /** Where the copy runs the dev server, in the repository, as the grant read it. */
  readonly workDir: string | null;
  /** Whose press or run allowed it. */
  readonly grantedBy: Principal | null;
}

/** One of a plan's usage windows while it is open: how full, and when it renews (`null`: unsaid). */
export interface UsageWindow {
  readonly percent: number;
  readonly resetsAt: number | null;
}

/** A login's plan's open usage windows, fullest first, and when the crew read them. */
export interface UsageReading {
  readonly windows: ReadonlyArray<UsageWindow>;
  readonly at: number;
}

export interface HostRecord {
  readonly frozenSince: number | null;
  readonly crewPorts: ReadonlyArray<{ readonly port: number; readonly routed: boolean | null }>;
  readonly served: CrewServed;
  readonly integration: { readonly branch: string | null; readonly head: string } | null;
  /** Since when its redeploy could not be read. */
  readonly unknownSince?: number | null;
}

/**
 * How long a frozen host's redeploy stays unreadable before the person is offered a thaw.
 */
export interface CrewTiming {
  readonly thawOfferMs: number;
}

export const DEFAULT_CREW_TIMING: CrewTiming = {
  thawOfferMs: 30 * 60_000,
};

/** What an effect keeps beside its payload until it settles (`Builder.effect`'s extras). */
export interface PendingExtras {
  readonly run?: string;
  readonly title?: string;
  readonly landed?: ReadonlyArray<string> | null;
  /** A copy's member, named in the error a lost lease raises. */
  readonly displayName?: string;
  /** Who asked a kept lane to start afresh. */
  readonly afresh?: Principal;
}

/**
 * What a crew effect is for, kept until it settles. Its payload is typed whole, so the state's
 * shape hash (`scripts/lib/state-shapes.ts`) sees a change to any payload a snapshot holds.
 */
export interface PendingEffect {
  readonly kind: string;
  readonly handle: string | null;
  readonly host: string | null;
  readonly taskId: string | null;
  readonly attempt: number | null;
  readonly payload: CrewEffectPayload & PendingExtras;
}

/** A delivery to a conversation, kept until its run is known and reached. */
export interface DeliveryRecord {
  readonly handle: string | null;
  readonly conversationId: ConversationId;
  readonly purpose: DeliveryPurpose | "stop" | "rotate" | "assign" | "archive" | "seam";
  readonly taskId: string | null;
  readonly principal: Principal;
  /** A Send's own words and files, without what went `along`: it goes again with them. */
  readonly text: string | null;
  readonly card: CrewCard | null;
  readonly runId: RunId | null;
  /** Its words go in the turn of a later run its own was folded into: read once that turn is. */
  readonly folded?: true;
  readonly attachments?: ReadonlyArray<ChatAttachment>;
  /** What waited for the crewmate's next turn and went with this one, each message by itself. */
  readonly along?: ReadonlyArray<KeptWords>;
}

/** An effect that failed for good: a row the person sees and may continue or drop. */
export interface AttentionRecord {
  readonly id: string;
  readonly handle: string | null;
  readonly taskId: string | null;
  readonly text: string;
  readonly at: number;
  /** A start's row: the card that pressed it, which says it in place. */
  readonly ask?: string;
  /** A start on main a copy refused for the crew's earlier landings no Draft has yet. */
  readonly unshipped?: true;
  /** The work it stands for, as an operation the person can continue or drop. */
  readonly operation?: OperationFacts;
  /**
   * A failed delivery's row (`isDeliveryRow`) that *Try again* sends once more: one the crew sent
   * to a conversation of no crewmate's that can go again (a run's report, a hold's release).
   */
  readonly redeliver?: Extract<CrewEffectPayload, { readonly kind: "crew.deliver" }>;
  /** A crewmate's turn its agent refused at the plan's usage limit (`limitHeld`). */
  readonly limit?: LimitFacts;
  /** The Mate was told of it, whose it is to set right: no row asks the person. */
  readonly withMate?: true;
  /** A copy kept as its crewmate left the crew (`copyKeptRowId`), which *Drop* lets go. */
  readonly kept?: KeptCopy;
}

/** A copy that outlived its crewmate's place in the crew: whose, where, and what only it holds. */
export interface KeptCopy {
  readonly displayName: string;
  readonly host: string | null;
  readonly leaseId?: string;
  readonly pool?: string;
  /** `null`: it couldn't be read. */
  readonly files: ReadonlyArray<string> | null;
  /** `null`: git couldn't count them. */
  readonly commits: number | null;
}

/** The one row of a copy kept as its crewmate left. */
export const copyKeptRowId = (handle: string): string => `copy-kept:${handle}`;

/** Whether a copy that left with its crewmate is being removed now. */
export const copyBeingRemoved = (
  state: Pick<CrewState, "effects">,
  handle: string | null,
): boolean =>
  Object.values(state.effects).some(
    (effect) => effect.kind === "crew.lane.remove" && effect.handle === handle,
  );

/** Whether a crew is gone and a copy of its is not. */
export const keepsCopy = (state: Pick<CrewState, "applied" | "attention">): boolean =>
  state.applied === null && state.attention.some((row) => row.kept !== undefined);

/**
 * A crewmate's agent at its plan's usage limit: the login, when the plan lifts (`null`: unsaid), and
 * the turn it refused, which *Continue on* sends again; `null` for a turn not the crew's to repeat.
 */
export interface LimitFacts {
  readonly login: string;
  readonly resetsAt: number | null;
  readonly turn: SentTurn | null;
  /**
   * The person stopped the run it belongs to: the turn goes again only when they continue it.
   * Absent on a row from before rows said so (`leaveOldRefused`).
   */
  readonly stopped?: boolean;
}

/** A turn the crew sent, with all that sending it again takes. */
export interface SentTurn extends Pick<
  DeliveryRecord,
  "card" | "principal" | "attachments" | "along"
> {
  readonly text: string;
  readonly purpose: DeliveryPurpose;
}

/** The id of a crewmate's usage-limit row: one per crewmate, the latest refusal's. */
export const limitRowId = (handle: string): string => `usage-limit:${handle}`;

/**
 * Why `login` holds the crewmates who run on it, in this crew: its plan refused one's turn (`plan`:
 * a usage-limit row stands on it, `limitHeld`), or its reading reached the usage stop of the run on
 * and the person did not let it past (`stop`, `RunRecord.pastStop`); `null` while it holds nobody.
 * The crew starts no turn on a held login and stops the ones running as it reaches the stop
 * (`usageRead`); each goes on once the hold ends, by itself where `resetsAt` says when (`null`:
 * unsaid). `percent` and `stop`: how full the plan is, and the run's stop it reached.
 */
export type LoginHold =
  | { readonly kind: "plan"; readonly resetsAt: number | null }
  | {
      readonly kind: "stop";
      readonly percent: number;
      readonly stop: number;
      readonly resetsAt: number | null;
    };

export const loginHold = (
  state: Pick<CrewState, "attention" | "usage"> & {
    readonly run:
      | (Pick<RunRecord, "state" | "handBack" | "pastStop"> & {
          readonly options: Pick<CrewRunOptions, "stopAtUsagePercent">;
        })
      | null;
  },
  login: string,
): LoginHold | null => {
  const refused = state.attention.flatMap((row) =>
    row.limit?.login === login ? [row.limit.resetsAt] : [],
  );
  if (refused.length > 0) {
    return { kind: "plan", resetsAt: latestRenewal(refused) };
  }
  const run = runOn(state);
  const stop = run?.options.stopAtUsagePercent ?? null;
  if (stop === null || run?.pastStop?.includes(login) === true) return null;
  const over = (state.usage[login]?.windows ?? []).filter((window) => window.percent >= stop);
  const fullest = over[0];
  if (fullest === undefined) return null;
  return {
    kind: "stop",
    percent: fullest.percent,
    stop,
    resetsAt: latestRenewal(over.map((window) => window.resetsAt)),
  };
};

/** When the last of these renews: a hold lifts once every one did; `null` where one is unsaid. */
const latestRenewal = (times: ReadonlyArray<number | null>): number | null =>
  times.includes(null) ? null : Math.max(...(times as ReadonlyArray<number>));

/**
 * The next moment after `nowMs` that may lift `login`'s hold: the soonest of its plan's windows,
 * and of its refusals, to renew. `null` for a login that holds nobody, or none of whose renewals is
 * said and still to come.
 */
export const nextRenewal = (state: CrewState, login: string, nowMs: number): number | null => {
  if (loginHold(state, login) === null) return null;
  const times = [
    ...(state.usage[login]?.windows ?? []).map((window) => window.resetsAt),
    ...state.attention.map((row) => (row.limit?.login === login ? row.limit.resetsAt : null)),
  ].filter((time): time is number => time !== null && time > nowMs);
  return times.length === 0 ? null : Math.min(...times);
};

/** The crewmate's usage-limit row while it stands: what *Continue on* takes up again. */
export const limitHeld = (
  state: Pick<CrewState, "attention">,
  handle: string,
): AttentionRecord | undefined =>
  state.attention.find((row) => row.id === limitRowId(handle) && row.limit !== undefined);

/** The one row that says the crew can't read a crewmate's copy, whatever read it how often. */
export const copyUnreadRowId = (handle: string): string => `copy-unread:${handle}`;

/** Why a copy can't be read: its service isn't mounted, git can't open it, or the look itself failed. */
export type CopyUnreadCause = "unmounted" | "git" | "failed";

export const copyUnreadWords = (host: string | null, cause: CopyUnreadCause): string =>
  ({
    unmounted: `Its copy of the code can't be read: ${host} isn't mounted.`,
    git: "Its copy of the code can't be read: git can't open it.",
    failed: "Its copy of the code couldn't be looked through.",
  })[cause];

export const isCopyUnreadRow = (id: string): boolean => id.startsWith(copyUnreadRowId(""));

/** A row a Mate before `copyUnreadRowId` raised anew with every sweep that failed. */
export const isOldSweepRow = (state: Pick<CrewState, "ownerId">, id: string): boolean =>
  id.startsWith(`${state.ownerId}/e/crew.sweep/`);

/** Whether a crewmate's row says its copy can't be read: it may hold work, however little it is known to. */
export const isCopyUnread = (state: Pick<CrewState, "attention">, handle: string): boolean =>
  state.attention.some((row) => row.id === copyUnreadRowId(handle));

/**
 * The writers whose copy the crew can't read and may read again now: nothing runs in it, and no
 * redeploy holds its host (its end sweeps the copy).
 */
export const unreadCopies = (state: CrewState): ReadonlyArray<MemberRecord & { host: string }> =>
  membersInOrder(state).filter(
    (member): member is MemberRecord & { host: string } =>
      member.host !== null &&
      (member.lane?.state === "ready" || member.lane?.state === "kept") &&
      isCopyUnread(state, member.handle) &&
      isFree(state, member.handle) &&
      !hostFrozen(state, member.host),
  );

/**
 * A row a delivery raised as it failed for good: its id is the delivery's effect id
 * (`<owner>/e/crew.deliver/<n>`).
 */
export const isDeliveryRow = (state: Pick<CrewState, "ownerId">, id: string): boolean =>
  id.startsWith(`${state.ownerId}/e/crew.deliver/`);

/**
 * Work the crew could not finish on its own: a check whose setup failed, a task its restart could
 * not carry on, a person's turn a restart cut. *Continue* takes it up again; *Drop it* lets it go.
 */
export interface OperationFacts {
  readonly kind: "dispatch" | "checkpoint" | "check" | "landing" | "rebuild";
  readonly stage: string;
  readonly confirmedStage: string;
  readonly status: "failed" | "interrupted";
  /** The state its task goes back to on *Continue*. */
  readonly resumeState: CrewTaskState;
  readonly startedBy: string;
  readonly attempt: number;
  /** A row of its own on *Needs you*; a failed check is its parked task's row. */
  readonly row: boolean;
  /** The effect *Continue* asks again, as it was asked. */
  readonly redo?: { readonly kind: string };
  /** The turn *Continue* sends again: its words, its card (`null`: a person's own words). */
  readonly turn?: {
    readonly text: string;
    readonly card: CrewCard | null;
    readonly principal: Principal;
    readonly attachments?: ReadonlyArray<ChatAttachment>;
    readonly along?: ReadonlyArray<KeptWords>;
  };
}

interface AppliedCrew {
  readonly definition: CrewDefinition;
  readonly briefVersion: number;
  /** When it was first applied: the crew's creation. */
  readonly createdAt?: number;
}

/**
 * A word naming the latest change that folds the same events into another state while the state's
 * shape stays. A stored snapshot is read only by a build whose state has its shape (hashed by the
 * build, `scripts/lib/state-shapes.ts`) and this word (`EngineStore`), so a change of shape needs
 * nothing here; a change of meaning alone writes a new word. A word, never a counter: two changes in
 * flight write different words and meet as a conflict.
 */
export const CREW_STATE_EPOCH = "gone-members-hold-nothing";

/**
 * What a noted error is about: a task, a host (its freeze or its claim), a
 * crewmate's kept copy or the crew's members (a
 * removal's leftovers). The note clears once that subject moves on (`evolve`), so it never
 * outlives the condition it names.
 */
export type NoteSubject = `task:${string}` | `host:${string}` | `copy:${string}` | "crew";

interface CrewNote {
  readonly text: string;
  readonly about: NoteSubject;
}

export interface CrewState {
  readonly ownerId: ConversationId;
  readonly headSeq: number;
  readonly applied: AppliedCrew | null;
  /** In the crew home's order. */
  readonly order: ReadonlyArray<string>;
  readonly members: Readonly<Record<string, MemberRecord>>;
  /** The `n` of each handle's conversation, so a handle added again gets a new one. */
  readonly ordinals: Readonly<Record<string, number>>;
  readonly tasks: Readonly<Record<string, TaskRecord>>;
  readonly nextTaskNumber: number;
  readonly run: RunRecord | null;
  readonly starting: StartingRun | null;
  /** A start given while another of the Mate's crews worked: it goes once none does. */
  readonly upNext: UpNext | null;
  /** The last start up next that could not start when its turn came, until a start is given. */
  readonly missedTurn: MissedTurn | null;
  /** The conversation that set the crew up, whose queue waits while the crew starts. */
  readonly holding: ConversationId | null;
  readonly lead: LeadRecord;
  readonly claims: Readonly<Record<string, ClaimRecord>>;
  readonly hosts: Readonly<Record<string, HostRecord>>;
  /** Each login's plan's open usage windows, from the gauges. */
  readonly usage: Readonly<Record<string, UsageReading>>;
  /** One cursor per observed conversation. */
  readonly cursors: Readonly<Record<string, number>>;
  /** The Mate's own conversation and the run it runs now: a landing waits for it. */
  readonly mate: { readonly conversationId: ConversationId | null; readonly runId: RunId | null };
  readonly effects: Readonly<Record<string, PendingEffect>>;
  readonly deliveries: Readonly<Record<string, DeliveryRecord>>;
  /** Armed wakes, by id. */
  readonly wakes: Readonly<
    Record<
      string,
      {
        readonly kind: string;
        readonly dueAt: number;
        /** The arming's own seq: a fire the scheduler read from an older arming is stale. */
        readonly armedSeq?: number;
        readonly word?: TaskProgressPayload;
      }
    >
  >;
  /** Effects asked so far: the next one's ordinal. */
  readonly effectSeq: number;
  /** A landing held, and the words it was held in: said once. */
  readonly heldLandings: Readonly<Record<string, string>>;
  readonly attention: ReadonlyArray<AttentionRecord>;
  readonly lastError: CrewNote | null;
  /** The crew's timing as the wiring set it; absent, the defaults. */
  readonly timing?: CrewTiming;
}

export const EMPTY_LEAD: LeadRecord = {
  lastWakeAt: null,
  woken: {},
  serving: null,
  escalated: {},
  questions: {},
  spokenBy: null,
  heard: [],
  landsOn: null,
};

export const initialCrewState = (ownerId: ConversationId): CrewState => ({
  ownerId,
  headSeq: 0,
  applied: null,
  order: [],
  members: {},
  ordinals: {},
  tasks: {},
  nextTaskNumber: 1,
  run: null,
  starting: null,
  upNext: null,
  missedTurn: null,
  holding: null,
  lead: EMPTY_LEAD,
  claims: {},
  hosts: {},
  usage: {},
  cursors: {},
  mate: { conversationId: null, runId: null },
  effects: {},
  deliveries: {},
  wakes: {},
  effectSeq: 0,
  heldLandings: {},
  attention: [],
  lastError: null,
});

/* ------------------------------------------------------------ reads */

/** Tasks a crewmate is not working on. */
const NOT_OPEN: ReadonlySet<CrewTaskState> = new Set([
  ...CREW_FINISHED_TASK_STATES,
  "proposed",
  "queued",
  "parked",
]);

/** The one task a crewmate works on: not proposed, queued, parked or finished. */
export const isOpenTask = (state: CrewTaskState): boolean => !NOT_OPEN.has(state);

/**
 * A writer needs its crew port while its app runs or it works a piece: one starting, or started
 * and not stopped. An idle crewmate's port goes to a builder that starts a piece.
 */
export const usesPort = (state: CrewState, member: MemberRecord): boolean =>
  member.app === "running" ||
  Object.values(state.tasks).some(
    (task) => task.owner === member.handle && (isStarting(task) || isOpenTask(task.state)),
  );

/**
 * The task's landing waits for the Mate's own chat to end its turn: only a writer without a pool
 * lands in the Mate's own checkout, under its chat's feet; a pool writer lands on its own leased
 * tree, and a reader lands nothing.
 */
export const landWaitsOnMate = (state: CrewState, task: TaskRecord): boolean => {
  const member = state.members[task.owner];
  return member?.kind === "writer" && member.pool === null && state.mate.runId !== null;
};

/** `seen` is the version the piece is at: what was said of any other says nothing of this one. */
export const isAtVersion = (task: TaskRecord, seen: number | undefined): boolean =>
  seen !== undefined && task.version?.number === seen;

/**
 * The piece's version once the engine committed `tip` in its copy. The engine's own merge of landed
 * code `onto` that version keeps its number, as its builder changed nothing; so does a turn that
 * committed nothing. Anything else is the next version, and so is another attempt's work.
 */
export const versionAt = (
  task: TaskRecord,
  tip: string | null,
  onto: string | null = null,
): PieceVersion => {
  const { version, counters } = task;
  return version !== undefined &&
    version.tip !== null &&
    version.attempt === counters.attempt &&
    (version.tip === tip || version.tip === onto)
    ? { ...version, tip }
    : { number: (version?.number ?? 0) + 1, tip, attempt: counters.attempt };
};

/** The piece's last verdict accepts it as it is now. */
export const accepted = (task: TaskRecord): boolean =>
  task.review?.verdict === "accept" && isAtVersion(task, task.review.version);

/** Who a pressed Land lands the piece as; `null` for none, or one pressed on another version. */
export const landsAs = (task: TaskRecord): Principal | null =>
  task.pressedLand != null && isAtVersion(task, task.pressedLand.version)
    ? task.pressedLand.as
    : null;

/** A Land pressed on the piece as it is now: on its first version, where it has none yet. */
export const pressedOn = (task: TaskRecord, as: Principal): PressedLand => ({
  as,
  version: task.version?.number ?? 1,
});

/** Why a verdict or a Land that names another version than the piece's own is refused. */
export const changedSince = (task: TaskRecord, seen: number): string | undefined => {
  const now = task.version?.number ?? 0;
  return now === seen
    ? undefined
    : `Piece ${task.number} changed since you looked at it: it is at version ${now} now, not ${seen}`;
};

/**
 * A built piece its run lands by itself: its check let it in, or its lead accepted it. Nobody is
 * asked to accept it, however long something holds the landing (`landHold`).
 */
export const runLands = (run: RunRecord, task: TaskRecord): boolean =>
  task.state === "ready" &&
  (run.options.landing === "check" || (run.options.landing === "lead" && accepted(task)));

/** A piece merging the code landed meanwhile because its builder asked, not to be checked. */
export const takingLanded = (task: TaskRecord): boolean =>
  task.state === "merging" && task.takeLanded === task.counters.attempt;

/**
 * The state a piece is shown in, and a press made from what was shown is checked against: at work
 * while its copy takes in the landed code its builder asked for, as it is not done.
 */
export const shownStateOf = (task: TaskRecord): CrewTaskState =>
  takingLanded(task) ? "working" : task.state;

export const tasksInOrder = (state: CrewState): ReadonlyArray<TaskRecord> =>
  Object.values(state.tasks).toSorted((a, b) => a.number - b.number);

/** A reader's task before its report: its verdict is not in yet. */
export const REVIEW_UNDER_WAY: ReadonlySet<CrewTaskState> = new Set([
  "proposed",
  "queued",
  "working",
  "rework",
  "blocked",
  "merging",
  "checking",
]);

/** The readers' tasks that review `task`, in board order. */
export const reviewsOf = (state: CrewState, task: TaskRecord): ReadonlyArray<TaskRecord> =>
  tasksInOrder(state).filter((other) => other.reviews === task.id);

/** A writer runs its own app on a crew port, which `crew_open_app` opens on its service. */
export const opensApp = (member: MemberRecord): boolean =>
  member.kind === "writer" && member.host !== null && member.crewPort !== null;

/**
 * Where a writer's own app answers inside the project, for a browser: its service, or on a pool
 * its own container (a lease's alias is only zcp's name for ssh), and its crew port.
 */
export const appAddressOf = (member: MemberRecord): string | null => {
  const host = member.pool === null ? member.host : member.container;
  return !host || member.crewPort === null ? null : `http://${host}:${member.crewPort}`;
};

/** What runs on a writer's crew port is being started, stopped or read: its `app` may be stale. */
export const appMoving = (state: CrewState, handle: string): boolean =>
  Object.values(state.effects).some(
    (effect) =>
      effect.handle === handle &&
      (effect.kind === "crew.app.run" ||
        effect.kind === "crew.app.stop" ||
        effect.kind === "crew.app.probe"),
  );

/** The writer's task a reader's task reviews, and that writer. */
export const reviewedWorkOf = (
  state: CrewState,
  task: TaskRecord,
): { readonly task: TaskRecord; readonly owner: MemberRecord } | undefined => {
  const reviewed = task.reviews === undefined ? undefined : state.tasks[task.reviews];
  const owner = reviewed === undefined ? undefined : state.members[reviewed.owner];
  return reviewed === undefined || owner === undefined ? undefined : { task: reviewed, owner };
};

/** A reader's verdict on `on` as it is now: none once `on` is at another version than it judged. */
export const verdictOn = (reader: TaskRecord, on: TaskRecord): TaskRecord["verdict"] =>
  isAtVersion(on, reader.verdict?.version) ? reader.verdict : undefined;

/** A verdict on `piece` as it is now, beside what its judge left for later on it before. */
export const judging = (
  piece: TaskRecord,
  before: Judged | null | undefined,
  later: ReadonlyArray<string>,
): Judged => {
  const { version } = piece;
  const kept = [
    ...new Set([...(before?.later ?? []), ...later.map((each) => each.trim())].filter(Boolean)),
  ];
  return {
    ...(version === undefined ? {} : { version: version.number }),
    ...(version?.tip == null ? {} : { tip: version.tip }),
    ...(kept.length === 0 ? {} : { later: kept }),
  };
};

/** What the lead and the readers of `piece` left for later on it. */
export const leftoversOf = (state: CrewState, piece: TaskRecord): ReadonlyArray<string> => [
  ...new Set([
    ...(piece.judged?.later ?? []),
    ...reviewsOf(state, piece).flatMap((reader) => reader.verdict?.later ?? []),
  ]),
];

/** The version of `piece` that `handle` last gave a verdict on, where the piece moved on since. */
export const judgedBefore = (
  state: CrewState,
  handle: string,
  piece: TaskRecord,
): (Judged & { readonly version: number; readonly tip: string }) | undefined => {
  const given =
    state.members[handle]?.kind === "lead"
      ? piece.judged?.by === handle
        ? piece.judged
        : undefined
      : reviewsOf(state, piece)
          .filter((reader) => reader.owner === handle)
          .at(-1)?.verdict;
  return given?.version === undefined ||
    given.tip === undefined ||
    isAtVersion(piece, given.version)
    ? undefined
    : { ...given, version: given.version, tip: given.tip };
};

/** The run that planned a review ended: the review never rides into the next one. */
export const reviewRunOver = (state: CrewState, review: TaskRecord): boolean =>
  review.runId !== null &&
  (state.run === null ||
    state.run.id !== review.runId ||
    state.run.state === "stopped" ||
    state.run.state === "finished");

/**
 * A review done with, of a piece now at a version its reader was never asked about: it opens again.
 * One its reader has a later review of that piece for stays done: the later one judges it.
 */
export const reviewOwed = (state: CrewState, review: TaskRecord, piece: TaskRecord): boolean =>
  review.state === "reviewed" &&
  !reviewsOf(state, piece).some(
    (later) =>
      later.owner === review.owner && later.number > review.number && later.state !== "discarded",
  ) &&
  piece.version !== undefined &&
  piece.version.number !== review.judges &&
  state.members[review.owner]?.kind === "reader" &&
  !reviewRunOver(state, review);

/** The version of `piece` a review's reader is asked about from now on. */
export const asksAbout = (piece: TaskRecord): Pick<TaskRecord, "judges"> =>
  piece.version === undefined ? {} : { judges: piece.version.number };

/** The readers' tasks that still review `task`: their verdicts on it as it is now are not in yet. */
export const reviewsUnderWay = (state: CrewState, task: TaskRecord): ReadonlyArray<TaskRecord> =>
  reviewsOf(state, task).filter(
    (other) => REVIEW_UNDER_WAY.has(other.state) || reviewOwed(state, other, task),
  );

/**
 * The branch a writer's piece starts from, merges in and lands into: its run's Draft branch, else
 * the branch its run lands on at its service; `null` outside a run and on a pool's own tree, where
 * your tree as it stands is the base.
 */
export const baseOf = (state: CrewState, member: MemberRecord): string | null => {
  const run = runOn(state);
  if (run === undefined || member.pool !== null || member.host === null) return null;
  return run.draft?.branch ?? run.lands?.find((land) => land.host === member.host)?.branch ?? null;
};

/** A reader still reviews `task`: the lead's verdict, and the person's Accept, wait for theirs. */
export const reviewUnderWay = (state: CrewState, task: TaskRecord): boolean =>
  reviewsUnderWay(state, task).length > 0;

/**
 * The reviewer a piece in review waits for while none of its reviews has begun, each reviewer at
 * work on another piece: its lead need not wait for that one (`nextWake`).
 */
export const reviewerElsewhere = (state: CrewState, task: TaskRecord): string | undefined => {
  if (!leadReviews(state)) return undefined;
  const underWay = reviewsUnderWay(state, task);
  return underWay.every(
    (review) => review.state === "queued" && openTaskOf(state, review.owner) !== undefined,
  )
    ? underWay[0]?.owner
    : undefined;
};

/** The reviewers' verdicts on `task` as it is now, rejections first. */
export const linkedVerdictsOf = (state: CrewState, task: TaskRecord) =>
  reviewsOf(state, task)
    .flatMap((other) => {
      const given = verdictOn(other, task);
      return given === undefined
        ? []
        : [{ ...given, by: other.owner, asker: other.askedBy ?? null }];
    })
    .toSorted((a, b) => Number(a.verdict === "accept") - Number(b.verdict === "accept"));

/** Where the reviews linked to `task` stand (`builtPieceReview`'s input). */
const linkedReviewsOf = (state: CrewState, task: TaskRecord): LinkedReviews => {
  if (reviewUnderWay(state, task)) return "under-way";
  const verdict = linkedVerdictsOf(state, task)[0]?.verdict;
  return verdict === undefined ? "none" : verdict === "reject" ? "rejected" : "accepted";
};

/** What a built piece's review waits for, or the verdict that moves it, by the one table. */
export const builtReviewOf = (state: CrewState, task: TaskRecord) =>
  builtPieceReview({
    leadReviews: leadReviews(state),
    leadAccepted: accepted(task),
    reviews: linkedReviewsOf(state, task),
  });

export const tasksOf = (state: CrewState, handle: string): ReadonlyArray<TaskRecord> =>
  tasksInOrder(state).filter((task) => task.owner === handle);

export const openTaskOf = (state: CrewState, handle: string): TaskRecord | undefined =>
  tasksOf(state, handle).find((task) => isOpenTask(task.state));

/**
 * The writer's app `crew_open_app` opens for `opener`, on the writer's service and crew port: a
 * reader's only the writer's whose task its own task reviews, the lead's any writer's.
 */
export const appToOpen = (
  state: CrewState,
  opener: { readonly handle: string; readonly kind: CrewMemberKind },
  handle: string,
): { readonly host: string; readonly port: number } | { readonly refusal: string } => {
  if (opener.kind === "reader") {
    const own = openTaskOf(state, opener.handle);
    const reviewed = own === undefined ? undefined : reviewedWorkOf(state, own);
    if (reviewed === undefined)
      return { refusal: "Your piece reviews no piece, so it opens no app." };
    if (reviewed.owner.handle !== handle) {
      return {
        refusal: `You open only @${reviewed.owner.handle}'s app: your piece reviews piece ${reviewed.task.number}.`,
      };
    }
  }
  const target = state.members[handle];
  if (target?.kind !== "writer") return { refusal: `@${handle} is no writer on the crew.` };
  if (target.host === null || target.crewPort === null) {
    return { refusal: `@${handle}'s copy has no crew port, so its app has nowhere to answer.` };
  }
  return { host: target.host, port: target.crewPort };
};

/** Where the writers' apps `opener` may open answer a browser: the ones `appToOpen` opens for it. */
export const appsToLookAt = (
  state: CrewState,
  opener: { readonly handle: string; readonly kind: CrewMemberKind },
): ReadonlyArray<string> =>
  membersInOrder(state).flatMap((writer) =>
    "refusal" in appToOpen(state, opener, writer.handle) ? [] : (appAddressOf(writer) ?? []),
  );

/** The committed version a verdict judges: what an open piece's check runs on, or passed. */
const versionToJudge = (task: TaskRecord): PieceVersion | undefined =>
  task.state === "checking" || CHECKED_STATES.has(task.state) ? task.version : undefined;

/**
 * Where `crew_diff` reads a crewmate's changes: a writer's copy on its host, or the version of its
 * piece that is built, whatever its copy holds since. A reader and the lead
 * change no files, which is an answer, not a failure: a reader's names the piece its piece reviews,
 * whose diff holds the work it judges.
 */
export const diffSourceOf = (
  state: CrewState,
  handle: string,
):
  | {
      readonly kind: "copy";
      readonly host: string;
      /** The writer's open piece, and its version a verdict may name; none while it is at work. */
      readonly piece: TaskRecord | undefined;
      readonly version: PieceVersion | undefined;
    }
  | {
      readonly kind: "changes-nothing";
      readonly reviews: { readonly number: number; readonly writer: string } | null;
    }
  | { readonly kind: "refusal"; readonly refusal: string } => {
  const target = state.members[handle];
  if (target === undefined)
    return { kind: "refusal", refusal: `There is no @${handle} on the crew.` };
  if (target.kind !== "writer") {
    const piece = openTaskOf(state, handle) ?? tasksOf(state, handle).at(-1);
    const reviewed = piece === undefined ? undefined : reviewedWorkOf(state, piece);
    return {
      kind: "changes-nothing",
      reviews:
        reviewed === undefined
          ? null
          : { number: reviewed.task.number, writer: reviewed.owner.handle },
    };
  }
  if (target.host === null)
    return { kind: "refusal", refusal: `@${handle}'s copy of the code is not made yet.` };
  const piece = openTaskOf(state, handle);
  return {
    kind: "copy",
    host: target.host,
    piece,
    version: piece === undefined ? undefined : versionToJudge(piece),
  };
};

export const membersInOrder = (state: CrewState): ReadonlyArray<MemberRecord> =>
  state.order.flatMap((handle) => {
    const member = state.members[handle];
    return member === undefined ? [] : [member];
  });

/**
 * The pieces a start with no task of its own is on: what the lead planned that no run has yet
 * (queued, or waiting for the person's Accept). None for a start on a task or a card's.
 */
export const plannedFor = (
  state: CrewState,
  press: {
    readonly goal?: unknown;
    readonly ask?: unknown;
    readonly from?: { readonly task?: unknown } | undefined;
  },
): ReadonlyArray<TaskRecord> =>
  ownsTask(press)
    ? []
    : tasksInOrder(state).filter(
        (task) =>
          task.source === "lead" &&
          task.runId === null &&
          (task.state === "queued" || task.state === "proposed"),
      );

/** Whether a start came with what it is on: a task given to the crew, or a crew-run card's. */
export const ownsTask = (press: Parameters<typeof plannedFor>[1]): boolean =>
  press.goal !== undefined || press.ask !== undefined || press.from?.task !== undefined;

/** What a run on the lead's plan is called: its first piece, and how many more it has. */
export const plannedTitle = ([first, ...rest]: ReadonlyArray<TaskRecord>): string | undefined =>
  first === undefined || rest.length === 0
    ? first?.title
    : `${first.title} and ${rest.length} more`;

/**
 * What the crew works on, as its rows, its report and its branch call it: its run's own title, else
 * its brief's, which is the Board task's for a run a Give started. A start on its way speaks first.
 */
export const crewWorkTitle = (state: CrewState): string => {
  const run = state.starting?.run ?? state.run;
  return run?.title ?? state.applied?.definition.brief.title ?? "";
};

export const leadOf = (state: CrewState): MemberRecord | undefined =>
  membersInOrder(state).find((member) => member.kind === "lead");

export const runningRun = (state: CrewState): RunRecord | undefined => {
  const phase = runPhase(state);
  return phase === "running" || phase === "wrapping-up" ? (state.run ?? undefined) : undefined;
};

/**
 * A piece of an earlier run not in the code: a piece made now never waits on it, since what becomes
 * of it is its own run's end, never this run's plan.
 */
export const earlierRunsOpenPiece = (state: CrewState, task: TaskRecord): boolean =>
  task.runId !== null &&
  task.runId !== (runningRun(state)?.id ?? null) &&
  task.state !== "landed" &&
  !CREW_NO_CODE_TASK_STATES.has(task.state);

/** A run is on: running or paused. */
export const runOn = <Run extends Pick<RunRecord, "state" | "handBack">>(state: {
  readonly run: Run | null;
}): Run | undefined => (livePhase(runPhase(state)) ? (state.run ?? undefined) : undefined);

/**
 * A builder's own piece, from the person's message while no run was on, that the Mate opens a
 * Draft for once it lands: only while no run is on still, else that run lands and reports it.
 */
export const handsOver = (state: CrewState, task: TaskRecord): boolean =>
  task.handTo !== undefined && runOn(state) === undefined;

/** The lead takes the crew's questions first: a run is running and the crew has a lead. */
export const leadAnswers = (state: CrewState): boolean =>
  runningRun(state) !== undefined && leadOf(state) !== undefined;

/** A passed check goes to the lead's review: a run is on, it lands after the lead's review, and there is a lead. */
export const leadReviews = (state: CrewState): boolean => {
  const run = runOn(state);
  return run !== undefined && run.options.landing === "lead" && leadOf(state) !== undefined;
};

/** The crew effects git work runs as: each holds its crewmate's copy while it runs. */
export const COPY_EFFECTS: ReadonlySet<string> = new Set([
  "crew.copy.acquire",
  "crew.copy.release",
  "crew.tree.start",
  "crew.lane.create",
  "crew.lane.reset",
  "crew.lane.keep",
  "crew.lane.remove",
  "crew.checkpoint",
  "crew.mergeIn",
  "crew.check",
  "crew.land",
  "crew.sweep",
]);

/**
 * A turn into a crewmate's conversation waits while the boot's sweep of its copy has not settled:
 * told now, it would start on a copy the sweep is still reading and committing. Its delivery is
 * told once the sweep's outcome is recorded. Nothing else a delivery carries starts a turn.
 */
export const deliveryWaitsOnSweep = (
  state: CrewState,
  handle: string | null,
  command: DeliverCommand,
): boolean =>
  handle !== null &&
  command._tag === "Send" &&
  Object.values(state.effects).some(
    (effect) => effect.handle === handle && effect.kind === "crew.sweep",
  );

/** A git effect holds the crewmate's copy: a press to it is refused as busy. */
export const copyBusy = (state: CrewState, handle: string): boolean =>
  Object.values(state.effects).some(
    (effect) => effect.handle === handle && COPY_EFFECTS.has(effect.kind),
  );

/** A git effect writes the crewmate's copy now (a check only reads it). */
export const copyWriting = (state: CrewState, handle: string): boolean =>
  Object.values(state.effects).some(
    (effect) =>
      effect.handle === handle && COPY_EFFECTS.has(effect.kind) && effect.kind !== "crew.check",
  );

/**
 * A turn the crew sent the crewmate is on its way: asked, or queued as a run the crew has not seen
 * start yet (a delivery closes when its run ends).
 */
const delivering = (state: CrewState, handle: string, held: ReadonlyArray<string>): boolean =>
  Object.entries(state.deliveries).some(
    ([id, delivery]) =>
      delivery.handle === handle && isTurnPurpose(delivery.purpose) && !held.includes(id),
  );

export const isTurnPurpose = (purpose: DeliveryRecord["purpose"]): purpose is DeliveryPurpose =>
  purpose !== "stop" &&
  purpose !== "rotate" &&
  purpose !== "assign" &&
  purpose !== "archive" &&
  purpose !== "seam";

/**
 * The crewmate's conversation runs a turn, or one is on its way; one the Mate's update holds back
 * (`held`) is not.
 */
export const isWorking = (
  state: CrewState,
  handle: string,
  held: ReadonlyArray<string> = [],
): boolean => state.members[handle]?.active != null || delivering(state, handle, held);

/**
 * A piece at work whose crewmate ended its turns with no report, also after its one nudge: it waits
 * for another piece, whose landing starts its next turn (`tellLanded`).
 */
export const waitsSilently = (task: TaskRecord): boolean =>
  task.state === "working" &&
  task.midway?.ending === NO_REPORT.ending &&
  task.nudgedAttempt === task.counters.attempt;

/**
 * Its last turn ended, or will end, with nothing more to do before another piece lands: it stands
 * silent, or its builder named the piece it waits for and that turn is not over or not saved yet.
 */
export const waitsForLanding = (task: TaskRecord): boolean =>
  waitsSilently(task) ||
  (task.state === "working" &&
    task.midway === null &&
    task.nudgedAttempt === task.counters.attempt);

/** A piece it depends on is still on the plan and not in: what its builder waits for, by name. */
export const waitsForPiece = (state: CrewState, task: TaskRecord): boolean =>
  task.dependsOn.some((id) => {
    const on = state.tasks[id];
    return on !== undefined && !CREW_FINISHED_TASK_STATES.has(on.state);
  });

/**
 * A piece at work whose turn a person stopped: it stands until a person takes it up again (their
 * message, Continue, Start afresh, or the run they start or resume). Neither its lead nor the crew
 * itself starts its next turn.
 */
export const personStopped = (task: TaskRecord): boolean =>
  task.state === "working" && task.midway?.ending === PERSON_STOPPED.ending;

/**
 * The piece's first turn is on its way. One that left the plan before that turn began starts nothing
 * any more, whatever its last start left on it.
 */
export const isStarting = (task: TaskRecord): boolean =>
  task.state === "queued" && task.starting !== null;

/** A crewmate the crew may hand a turn to now: nothing runs in its conversation or its copy. */
export const isFree = (state: CrewState, handle: string): boolean =>
  !isWorking(state, handle) &&
  !copyBusy(state, handle) &&
  !Object.values(state.tasks).some((task) => task.owner === handle && isStarting(task));

/**
 * The crew starts no piece of the crewmate's by itself now: its login holds it, or the piece is of
 * the lead's plan and no run is running.
 */
export const startWaits = (
  state: CrewState,
  member: Pick<MemberRecord, "login">,
  task: Pick<TaskRecord, "source">,
): boolean =>
  (task.source === "lead" && runningRun(state) === undefined) ||
  loginHold(state, member.login) !== null;

export const hostFrozen = (state: CrewState, host: string | null): boolean =>
  host !== null && (state.hosts[host]?.frozenSince ?? null) !== null;

/**
 * The crew starts no turn of its own for the crewmate now: its run is paused, its login holds it
 * (`loginHold`), or a redeploy froze its copy's host. What the crew sends it meanwhile waits for its
 * next turn (`sendTurn`); the person's own words go whatever holds it.
 */
export const crewHolds = (state: CrewState, member: MemberRecord): boolean =>
  state.run?.state === "paused" ||
  loginHold(state, member.login) !== null ||
  hostFrozen(state, member.host);

/**
 * What a person names to take the start up next off (`dropUpNext`): the moment it was given. One of
 * a Board task has none: HQ holds that task, so *Put back* on it takes the start off.
 */
export const upNextKey = (upNext: UpNext): string | undefined =>
  upNext.press.from?.task === undefined ? String(upNext.at) : undefined;

/** The Mate's own conversations the crew reads: a deploy call in one of them freezes its host. */
export const mateConversations = (state: CrewState): ReadonlyArray<ConversationId> => {
  const crewmates = new Set<string>(
    membersInOrder(state).map(({ conversationId }) => conversationId),
  );
  return Object.keys(state.cursors)
    .filter((id) => !crewmates.has(id))
    .map((id) => ConversationId.make(id));
};

/** A pool writer whose pool had no free copy: it waits for one to be given back. */
export const copyWaits = (member: Pick<MemberRecord, "lane">): boolean =>
  member.lane?.state === "waiting";

/**
 * A pool writer whose last ask for a copy got none: its pool was full, or the ask was refused or
 * failed. It asks again by itself once a copy may be free, and as the Mate restarts.
 */
export const copyDenied = (member: Pick<MemberRecord, "lane" | "pool" | "host">): boolean =>
  member.pool !== null &&
  member.host === null &&
  (member.lane?.state === "waiting" || member.lane?.state === "failed");

/** The hosts a redeploy holds frozen. */
export const frozenHosts = (state: CrewState): ReadonlyArray<string> =>
  Object.keys(state.hosts).filter((host) => hostFrozen(state, host));

/** The crewmate's copy shows on its dev service: a landing would pull the floor from under it. */
export const laneShown = (state: CrewState, handle: string): boolean =>
  Object.values(state.claims).some(
    (claim) =>
      claim.handle === handle &&
      (claim.state === "starting" || claim.state === "held" || claim.state === "releasing"),
  );

/** How full a login's plan is: its fullest open window; `null` with no reading. */
export const usageOf = (state: Pick<CrewState, "usage">, login: string): number | null =>
  state.usage[login]?.windows[0]?.percent ?? null;

/**
 * The fullest usage window of the logins this run uses, of those its stop still holds (not let past
 * it, `RunRecord.pastStop`), and whose it is; `null` before any reading. A writer the run's plan has
 * no piece for uses none of its own.
 */
export const fullestUsage = (
  state: CrewState,
): { readonly login: string; readonly percent: number } | null => {
  const past = new Set(state.run?.pastStop ?? []);
  const owners = new Set(
    tasksInOrder(state).flatMap((task) => (task.runId === state.run?.id ? [task.owner] : [])),
  );
  const readings = membersInOrder(state).flatMap(({ handle, kind, login }) => {
    if (kind === "writer" && owners.size > 0 && !owners.has(handle)) return [];
    const percent = past.has(login) ? null : usageOf(state, login);
    return percent === null ? [] : [{ login, percent }];
  });
  return readings.reduce<(typeof readings)[number] | null>(
    (fullest, reading) =>
      fullest === null || reading.percent > fullest.percent ? reading : fullest,
    null,
  );
};

/** The run's clock at `nowMs`: what it kept, and what it counts on since. */
export const runElapsedMs = (run: RunRecord, nowMs: number): number =>
  run.keptMs + (run.since === null ? 0 : Math.max(0, nowMs - run.since));

/** A crewmate's seat in this crew: its copy's names key by it (`crewLanes.ts`). */
export const seatOf = (state: Pick<CrewState, "ownerId">, handle: string): CrewSeat => ({
  crew: crewIdOfOwner(state.ownerId),
  handle,
});

/** The conversation id a crewmate is named by at Apply; `n` rises when a removed handle returns. */
export const crewmateConversationId = (crew: string, handle: string, n: number): string =>
  `crew-${crew}-${handle}-${n}`;

/**
 * Whether the crew works now: a run not stopped or finished (a paused one included), or one
 * getting its Draft's code. A Mate's crews work one at a time.
 */
export const isAtWork = (state: Pick<CrewState, "run" | "starting">): boolean =>
  openPhase(runPhase(state));

/**
 * Whether the crew holds a crew-run card's start (`ask`, the card's key): up next, being started,
 * or a run of it not finished. One card is one run: another crew of the Mate is refused it.
 */
export const holdsAsk = (
  state: Pick<CrewState, "run" | "starting" | "upNext">,
  ask: string,
): boolean =>
  state.upNext?.press.ask === ask ||
  state.starting?.run.ask === ask ||
  (state.run !== null && state.run.state !== "finished" && state.run.ask === ask);

/** The crew a crewmate's conversation is of (a crew id has no dash); none for another's. */
export const crewOfConversation = (conversationId: string): string | undefined =>
  conversationId.startsWith("crew-") ? conversationId.split("-")[1] : undefined;

/** The lead was woken for `key` and is not to be woken for it again. */
export const wokenFor = (state: CrewState, key: string): boolean => state.lead.woken[key] === true;

/** A question's key, once per asking. */
export const questionKey = (task: Pick<TaskRecord, "id" | "askedAt">): string =>
  `question:${task.id}:${task.askedAt ?? 0}`;

/**
 * What words for the lead answer: its question, once per asking, else what it last said. The web
 * sends the key back with the answer, so that late words never answer a newer question.
 */
export const leadReplyKey = (
  state: Pick<CrewState, "lead" | "members">,
  handle: string,
): string => {
  const asked = state.lead.questions[handle];
  return asked === undefined
    ? `said:${handle}:${state.members[handle]?.lastEnd?.at ?? 0}`
    : `question:${handle}:${asked.at}`;
};

/** The questions of one piece its lead takes before the next is the person's. */
const LEAD_QUESTIONS_MAX = 5;

/** A question's words, for whether it is asked again. */
const askedWords = (question: string): string =>
  question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The lead had its say on what a crewmate asks now: the crewmate has not reported since its last
 * question, which the lead was asked and did not pass on, and asks the same again, or its lead
 * took `LEAD_QUESTIONS_MAX` of its piece already. The question is the person's; any other next
 * question is the lead's, as the first was.
 */
export const leadHadItsSay = (state: CrewState, task: TaskRecord, question: string): boolean =>
  task.report?.status === "blocked" &&
  wokenFor(state, questionKey(task)) &&
  state.lead.escalated[questionKey(task)] === undefined &&
  (askedWords(task.report.question ?? "") === askedWords(question) ||
    Object.keys(state.lead.woken).filter(
      (key) => key.startsWith(`question:${task.id}:`) && wokenFor(state, key),
    ).length >= LEAD_QUESTIONS_MAX);

/** The pieces that wait for the Mate: their question went to it (`askMate`). */
export const mateAsksOf = (
  state: CrewState,
): ReadonlyArray<{ readonly number: number; readonly handle: string; readonly taskId: string }> =>
  tasksInOrder(state).flatMap((task) =>
    task.state === "blocked" && task.report?.needs === "mate"
      ? [{ number: task.number, handle: task.owner, taskId: task.id }]
      : [],
  );

/**
 * A stopped piece's key, once per attempt. A stop its lead takes leaves only by *Try again* or
 * *Start afresh*, which open the next attempt, or by a discard: *Continue* goes on only from a stop
 * with a failed step, which the lead never takes (`leadTakesStop`). So one attempt holds at most
 * one stop of the lead's.
 */
export const stopKey = (task: Pick<TaskRecord, "id" | "counters">): string =>
  `stopped:${task.id}:${task.counters.attempt}`;

/**
 * Its agent refused the stopped piece's turns, and its crewmate still runs on that login and
 * model: another model is its way on, never the same again.
 */
export const agentRefused = (state: CrewState, task: TaskRecord): boolean => {
  const refusedOn = task.wait?.refusedOn;
  const owner = state.members[task.owner];
  return (
    refusedOn !== undefined &&
    owner !== undefined &&
    owner.login === refusedOn.login &&
    owner.model === refusedOn.model
  );
};

/** A review's key, once per version. */
export const reviewKey = (task: Pick<TaskRecord, "id" | "version">): string =>
  `review:${task.id}:v${task.version?.number ?? 0}`;

/** A piece of the run on, paused or not. */
export const ofRunOn = (state: CrewState, task: TaskRecord): boolean =>
  task.runId !== null && task.runId === runOn(state)?.id;

/** The lead was asked about this piece before its reviewer could begin (`reviewerElsewhere`). */
export const earlyReviewKey = (task: Pick<TaskRecord, "id" | "version">): string =>
  `${reviewKey(task)}:early`;

/** How long a builder works on one piece before its lead looks whether to cut it, and again after. */
export const LONG_PIECE_MS = 2 * 60 * 60_000;

/**
 * How long a run's piece still in its builder's hands has been at work since it last went to its
 * builder, in whole spans of `LONG_PIECE_MS`, and when the next one is over; `undefined` for any
 * other piece. A piece sent back starts over: whoever sent it back has just read it.
 */
export const longPiece = (
  state: CrewState,
  task: TaskRecord,
  now: number,
): { readonly spans: number; readonly next: number } | undefined => {
  const begun = task.attemptRows?.at(-1)?.startedAt;
  if (task.state !== "working" && task.state !== "rework") return undefined;
  if (personStopped(task)) return undefined;
  if (begun === undefined || task.runId === null || task.runId !== runOn(state)?.id)
    return undefined;
  if (state.members[task.owner]?.kind !== "writer") return undefined;
  const spans = Math.floor((now - begun) / LONG_PIECE_MS);
  return { spans, next: begun + (spans + 1) * LONG_PIECE_MS };
};

/** The lead was asked about this attempt at the piece once it had run for so many spans (`longPiece`). */
export const longPieceKey = (task: Pick<TaskRecord, "id" | "counters">, spans: number): string =>
  `long:${task.id}:${task.counters.attempt}:${spans}`;

/** The lead ended its first turn on this piece's review with no verdict (`settleLead`). */
export const noVerdictKey = (task: Pick<TaskRecord, "id" | "version">): string =>
  `${reviewKey(task)}:no-verdict`;
