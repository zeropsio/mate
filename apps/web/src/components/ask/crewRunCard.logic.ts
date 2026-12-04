/**
 * A crew run as its one card in the conversation (`CrewRunCard`), from the Mate's proposal to the
 * run's end: the card stands where the run was proposed and never changes kind or place; only its
 * marks, its one sentence and its one press change. This is its one derivation: the proposal's
 * card (`crew-run` fence) and the "New crew" card (`crew-ask` fence) both read it, and their
 * components only draw its answer.
 *
 * - Before a plan: the sentence alone — the proposal's why, the copies on their way, whose copy is
 *   late, why it could not start — and on a proposal the crew it starts and the limits it keeps.
 * - From the lead's planning on: four lanes (planned, being built, the review, the Mate's code),
 *   every piece of this run's plan one mark on the lane it stands in, then one sentence only where
 *   the picture cannot say it (a question's words, a failure's cause, a limit reached, how it
 *   ended), and every piece by name in the fold with what the run used of its limits.
 * - One press for what waits on this reader, in order: the lead's plan, a review, a question, a
 *   failure, a broken copy; a paused run's Resume, a limit's Go on, a stopped run's Finish, an
 *   ended run's changes. A reader who may not run the crew gets none, and a line saying who may.
 *
 * A run's pieces are the crew's tasks made since it started (`crewRunTasks`): the crew's plan
 * names no run. A run whose end report arrived says how it ended in the report's words until the
 * card's press starts the crew again; one a later run replaced has only that report.
 *
 * The conversation's header reads the same answer for the crew's current run, whichever card
 * named it (`crewRunNow`): its count, its lanes and what waits on the reader are the card's.
 */
import type { CrewLockOwnership } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  type CrewMeter,
  crewShowsMoney,
  crewShowsPlan,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  CREW_WRAPPING_UP,
  type CrewRunLimitPart,
  crewBrokenCopyWord,
  crewJobLine,
  crewLockWords,
  crewNeedSentence,
  crewPossessive,
  crewRoleTag,
  crewRunKeepsWords,
  crewRunLimitParts,
  crewStoppedWords,
  formatCrewDuration,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  CREW_NO_CODE_TASK_STATES,
  type CrewAttention,
  type CrewCommand,
  type CrewRun,
  type CrewRunEndReceipt,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { createSharer } from "@t3tools/shared/structuralSharing";

import { crewRunStanding } from "../zerops/crew/CrewHead.logic";
import { CREW_RUN_DEFAULT_LIMITS } from "../zerops/crew/CrewRunDialog.logic";
import { crewNeedActions } from "../zerops/crew/CrewRows.logic";
import { crewAskGoalLead } from "./crewAsk.logic";
import { CREW_CARD_WORDS } from "./crewCard.logic";
import {
  type CrewReportEnd,
  crewReportEnd,
  crewReportPiece,
  crewReportSaysMore,
} from "./crewReport.logic";

/** Who reads the card: one who may run the crew, or one who reads along, and whose crew it is. */
export type CrewRunViewer =
  | { readonly kind: "runs" }
  | {
      readonly kind: "reads";
      readonly lock: CrewLockOwnership;
      /** The Mate's owner by name, whose review a finished piece waits for; `null` unknown. */
      readonly owner: string | null;
    };

export interface CrewRunCardInput {
  /**
   * The card's ask: the run is this card's while it names it. `null` stands for no card: the
   * crew's current run and its start, whichever card named them (`crewRunNow`).
   */
  readonly key: string | null;
  /**
   * The run the card proposes: its why, or `null` without one. `null` for a card that proposes no
   * run of its own (the "New crew" card), which draws only a run its press started.
   */
  readonly proposal: { readonly why: string | null; readonly goal: string } | null;
  /** `null` while the crew is unread. */
  readonly crew: CrewSnapshot | null;
  /** The newest end report in the card's conversation that names the card; `null` before one. */
  readonly report: CrewRunEndReceipt | null;
  /** The crewmates whose turn runs now, by handle (`CrewmateView.working`). */
  readonly working: ReadonlySet<string>;
  readonly mateName: string;
  readonly viewer: CrewRunViewer;
  /** Presses act on what is shown: the crew is current here and whose its logins are is read. */
  readonly ready: boolean;
  /**
   * This reader may stop the card's run, as the Crew tab's head decides it (`crewModePressLock`):
   * every member may, a colleague who reads along may not.
   */
  readonly stops: boolean;
  /** The Draft the proposal names is no longer open: nothing starts in it. */
  readonly draftClosed: boolean;
  /** What the run costs (`useCrewMeter`). */
  readonly meter: CrewMeter;
  readonly plan: string;
  /** Now, for how long a wait has stood and the run's clock. */
  readonly nowMs: number;
  /** The Crew tab draws beside this conversation: a press or a mark may open it. */
  readonly opensTab: boolean;
  /** The Mate's application is known, so the change a run made can open. */
  readonly opensChanges: boolean;
}

/**
 * Where the card's run is: `proposed` until Start; `unavailable` with no crew to start or crews
 * off; `elsewhere` while another run works; `starting`, `late` or `refused` while it starts; then
 * `planning` (the lead plans and no piece exists yet), `running`, `paused`, `limit` (paused at a
 * limit), `finishing`, `stopped` and `ended`.
 */
export type CrewRunPhase =
  | "proposed"
  | "unavailable"
  | "elsewhere"
  | "starting"
  | "late"
  | "refused"
  | "planning"
  | "running"
  | "paused"
  | "limit"
  | "finishing"
  | "stopped"
  | "ended";

/**
 * A tone: `quiet` matters to nobody now · `busy` at work · `waiting` waits on this reader ·
 * `failed` broke · `ok` in the Mate's code · `held` waits on someone else, or stands stopped.
 */
export type CrewRunTone = "quiet" | "busy" | "waiting" | "failed" | "ok" | "held";

/**
 * How a piece is drawn on its lane: `next` to come · `builds` being built · `waits` started and
 * waiting · `asks` its builder asks this reader · `broke` failed or not moving · `ready` waits for
 * this reader's review · `theirs` waits on someone else · `checking` being reviewed by the crew ·
 * `added` in the Mate's code.
 */
export type CrewMarkKind =
  | "next"
  | "builds"
  | "waits"
  | "asks"
  | "broke"
  | "ready"
  | "theirs"
  | "checking"
  | "added";

/** One piece of the plan on its lane. */
export interface CrewRunMark {
  /** The piece's task id: the mark keeps it as it travels between lanes. */
  readonly id: string;
  readonly kind: CrewMarkKind;
  /** The piece, its builder and what it waits for: its tooltip and its name. */
  readonly words: string;
  /** What pressing it opens: the piece's review, the Crew tab, or nothing here. */
  readonly opens:
    | { readonly kind: "review"; readonly taskId: string }
    | { readonly kind: "tab" }
    | null;
}

export interface CrewRunLane {
  readonly id: "plan" | "build" | "review" | "code";
  readonly title: string;
  readonly tone: CrewRunTone;
  readonly marks: ReadonlyArray<CrewRunMark>;
  /** The crewmate at work on the lane itself, by handle: the lead planning. */
  readonly face: string | null;
  /** How long what stands here has waited: "52 m"; `null` for no wait. */
  readonly waited: string | null;
}

/** How a crewmate's face stands in the run. */
export type CrewFaceState = "idle" | "working" | "asks" | "broke" | "late" | "coming";

export interface CrewRunFace {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly state: CrewFaceState;
  /** Its name and what it is at: its tooltip. */
  readonly words: string;
}

/** A crewmate as the fold lists the crew: face, name, what it does. */
export interface CrewRunMember {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** What it does beside its name where its job does not say it ("Lead", "Reviews"). */
  readonly tag: string | null;
  readonly job: string;
}

/** The limits a proposed run keeps: each a short figure, and the whole rule. */
export interface CrewRunTerms {
  /** "$20", "80 % of plan", "8 h". */
  readonly figures: ReadonlyArray<{
    readonly kind: "money" | "plan" | "time";
    readonly words: string;
  }>;
  /** "Stops at 8 h or 80 % of your Claude plan". */
  readonly rule: string;
}

export interface CrewRunSay {
  readonly tone: CrewRunTone;
  readonly words: string;
}

/**
 * What of the run waits on this reader first, which the card's one press is about: the lead's
 * plan, finished pieces to review, a builder's question, a failing check, a stuck piece, a broken
 * copy, a pause, a limit reached, a late copy. `count`: everything of the run that waits on them.
 * `face`: whose face it wears, by handle — the crewmate it is about, else the lead; `null` with
 * neither. `waited`: how long it has waited ("52 m"), where the crew says since when.
 */
export type CrewRunWait = CrewRunWaitAbout & {
  readonly count: number;
  readonly face: string | null;
  readonly waited: string | null;
};

type CrewRunWaitAbout =
  | { readonly kind: "plan" | "fails" | "stuck" | "copy" | "paused" | "limit" | "late" }
  | { readonly kind: "review"; readonly pieces: number }
  | { readonly kind: "asks"; readonly who: string };

/** What the card's one press does. */
export type CrewRunPressAction =
  | { readonly kind: "start" }
  /** The Crew tab: the lead's plan, a question's answer box. */
  | { readonly kind: "tab" }
  | { readonly kind: "review"; readonly taskId: string }
  | { readonly kind: "command"; readonly command: CrewCommand }
  /** The run's limits, raised: the run dialog's resume. */
  | { readonly kind: "goOn" }
  /** A new run on what is left, naming the card. */
  | { readonly kind: "finish" }
  | {
      readonly kind: "changes";
      readonly draft: { readonly repo: string; readonly number: number };
    };

/**
 * The press goes somewhere else — the Crew tab, a review, the run dialog, the run's change — rather
 * than acting where it stands: a popover it stands in closes first.
 */
export const crewRunPressLeaves = (action: CrewRunPressAction): boolean =>
  action.kind !== "command";

/** The card's one press. */
export type CrewRunPress = CrewRunPressAction & {
  readonly label: string;
  /** What it does: its tooltip. */
  readonly does: string;
  readonly variant: "primary" | "secondary";
  readonly disabled: boolean;
};

export interface CrewRunMenuItem {
  readonly label: string;
  readonly action: CrewRunPressAction;
}

export interface CrewRunPiece {
  readonly id: string;
  /** Its title up to the first colon, and its whole title. */
  readonly name: string;
  readonly title: string;
  /** Its builder, by handle. */
  readonly who: string;
  /** What its group does not say; `null` where the group says it all. */
  readonly words: string | null;
  readonly tone: "attention" | "failed" | null;
}

/** The fold's pieces, by where they stand, each group headed by the mark its pieces wear. */
export interface CrewRunGroup {
  readonly id: "yours" | "checking" | "building" | "next" | "added" | "off";
  readonly label: string;
  /** `null`: no lane draws them (taken off the plan, closed with nothing to add). */
  readonly mark: CrewMarkKind | null;
  readonly pieces: ReadonlyArray<CrewRunPiece>;
}

export interface CrewRunCard {
  readonly phase: CrewRunPhase;
  /** The crew, the lead first: each face in the mood of what it is at. */
  readonly roster: ReadonlyArray<CrewRunFace>;
  /** From the lead's planning on; `null` before a plan, or for a run only its report tells. */
  readonly lanes: ReadonlyArray<CrewRunLane> | null;
  /** The pieces on the plan: what the lanes draw. */
  readonly total: number;
  /** What the picture cannot say; `null` where it says it all. */
  readonly say: CrewRunSay | null;
  /** What waits on this reader first; `null` for nothing, and for a reader who may not act. */
  readonly waits: CrewRunWait | null;
  readonly press: CrewRunPress | null;
  /** The quiet ways on, behind ···. */
  readonly menu: ReadonlyArray<CrewRunMenuItem>;
  /** Who is on the crew, for the fold before any piece exists. */
  readonly crew: ReadonlyArray<CrewRunMember>;
  /**
   * What the fold holds: who is on the crew (a proposal, the lead planning), every piece by name,
   * or where the pieces of a run only its report tells are now; `null`: no fold.
   */
  readonly fold: "crew" | "pieces" | "report" | null;
  /** The limits a proposal keeps; `null` once it is no proposal. */
  readonly terms: CrewRunTerms | null;
  /** What the proposal gives the crew to do, before its first heading; `null` once it is none. */
  readonly goal: string | null;
  readonly groups: ReadonlyArray<CrewRunGroup>;
  /**
   * What the run used of its limits while it runs within them — under way, paused, at a limit;
   * empty once it ended, finished or stopped, and with no run of this card on the crew.
   */
  readonly usage: ReadonlyArray<CrewRunLimitPart>;
  /** How a run that no longer works stands, in a word: "Finished", "Stopped"; `null` before. */
  readonly standing: string | null;
  /** How the run ended, as its report says it; `null` before the report. */
  readonly end: CrewReportEnd | null;
  /** Why this reader may not act, and who may; `null` for one who may. */
  readonly watch: string | null;
}

/** A task's states while it is with its builder: made, checked or going in. */
const BUILDING: ReadonlySet<CrewTask["state"]> = new Set([
  "working",
  "rework",
  "merging",
  "checking",
  "landing",
  "blocked",
]);

/** A finished piece's states while it waits for its review. */
const IN_REVIEW: ReadonlySet<CrewTask["state"]> = new Set(["review", "ready", "waiting-on-you"]);

/** What says a piece broke or does not move: each opens with its cause. */
const BROKE: ReadonlySet<CrewAttention["kind"]> = new Set([
  "check-failed",
  "cant-start",
  "stalled",
  "parked",
  "conflict",
  "interrupted",
  "dependency-gone",
  "dependency-elsewhere",
]);

/** What says a finished piece waits, and since when. */
const REVIEW_WAIT: ReadonlySet<CrewAttention["kind"]> = new Set([
  "ready-to-land",
  "review-wait",
  "landing-wait",
]);

/** What a crewmate does while its turn runs. */
const AT_WORK: Readonly<Record<Crewmate["kind"], string>> = {
  writer: "Building",
  reader: "Reviewing",
  lead: "Planning",
};

/** The roster's order: the lead, then who builds, then who reviews. */
const KIND_ORDER: ReadonlyArray<Crewmate["kind"]> = ["lead", "writer", "reader"];

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** A sentence's first letter lowered, to follow a name. */
const lowered = (words: string): string => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

/**
 * A run's pieces, in their numbers' order: the crew's tasks made since the run started, and those
 * made before it that were still open when it started — what a run started again on a stopped
 * run's leftovers finishes. The crew's plan names no run, so this is the one place a run's pieces
 * are told from the rest. An earlier task taken off the plan, or closed with nothing to add, says
 * nothing of when, so it is left out; so is one in the Mate's code that says nothing of when it
 * went in.
 */
export function crewRunTasks(
  tasks: ReadonlyArray<CrewTask>,
  run: Pick<CrewRun, "startedAt">,
): ReadonlyArray<CrewTask> {
  const startedAt = Date.parse(run.startedAt);
  const inBefore = (task: CrewTask) =>
    task.state === "landed" && (task.landedAt === null || Date.parse(task.landedAt) < startedAt);
  return tasks
    .filter(
      (task) =>
        Date.parse(task.createdAt) >= startedAt ||
        (task.state !== "discarded" &&
          !CREW_NO_CODE_TASK_STATES.has(task.state) &&
          !inBefore(task)),
    )
    .toSorted((a, b) => a.number - b.number);
}

/**
 * Whether a piece counts, and where: off the plan (taken off it, or answered or reviewed with
 * nothing to add), in the Mate's code (landed: only a piece that put code in), or still to do.
 * The card's lanes and every count of a run read this.
 */
function pieceCount(task: Pick<CrewTask, "state">): "off" | "code" | "open" {
  if (task.state === "discarded" || CREW_NO_CODE_TASK_STATES.has(task.state)) return "off";
  return task.state === "landed" ? "code" : "open";
}

/**
 * How far a run is, as its card's lanes count it: its pieces in the Mate's code of its pieces on
 * the plan (`crewRunTasks`); with no run, every piece of the crew's plan counted the same way.
 * `null` while there is none.
 */
export function crewRunCount(
  tasks: ReadonlyArray<CrewTask>,
  run: Pick<CrewRun, "startedAt"> | null,
): { readonly inCode: number; readonly total: number } | null {
  const counted = (run === null ? tasks : crewRunTasks(tasks, run))
    .map(pieceCount)
    .filter((count) => count !== "off");
  return counted.length === 0
    ? null
    : { inCode: counted.filter((count) => count === "code").length, total: counted.length };
}

/** A start's row the card pressed: why it still waits, or why its Draft refused it. */
const startRow = (crew: Pick<CrewSnapshot, "attention">, key: string | undefined) =>
  key === undefined
    ? undefined
    : crew.attention.find((row) => row.kind === "draft-refused" && row.ask === key);

/**
 * Why this card's start did not begin, in its Draft's words — a copy holding work the Draft lacks,
 * a tree on another branch, a fetch refused — said in place on the card, whose Start tries again;
 * `null` while none was refused, or while the start still waits.
 */
export function crewStartRefused(
  crew: Pick<CrewSnapshot, "attention" | "starting"> | null,
  key: string,
): string | null {
  if (crew === null || crew.starting?.ask === key) return null;
  return startRow(crew, key)?.text ?? null;
}

/** Where a piece stands, as its lane and its mark draw it. */
interface Placed {
  readonly task: CrewTask;
  readonly lane: CrewRunLane["id"] | "off";
  readonly kind: CrewMarkKind | null;
  /** What it waits on this reader for, or why it broke: its rows. */
  readonly row: CrewAttention | undefined;
}

/** What a run is read from where no card stands: the card's input without a card's own. */
export type CrewRunNowInput = Omit<CrewRunCardInput, "key" | "proposal" | "report" | "draftClosed">;

/**
 * The crew's current run as a card would draw it, whichever card named it, for a surface that
 * stands for no card (the conversation's header): its start, its lanes, its sentence, what waits
 * on the reader and its press; `null` while the crew has no run and none is starting.
 */
export function crewRunNow(input: CrewRunNowInput): CrewRunCard | null {
  return crewRunCard({ ...input, key: null, proposal: null, report: null, draftClosed: false });
}

/** Preserve the last card while its read describes the same run. */
export const crewRunCardSharer = () => createSharer<CrewRunCard | null>();

export function crewRunCard(input: CrewRunCardInput): CrewRunCard | null {
  const { crew, key, report, mateName, viewer } = input;
  const run = crew?.run ?? null;
  const runs = viewer.kind === "runs";
  const owner = viewer.kind === "reads" ? (viewer.owner ?? "its owner") : null;
  const crewmates = crew?.crewmates ?? [];
  const nameOf = (handle: string | null): string =>
    crewmates.find((crewmate) => crewmate.handle === handle)?.displayName ?? "The crew";
  const lead = crewmates.find((crewmate) => crewmate.kind === "lead");
  const since = (at: string | undefined): string | null =>
    at === undefined ? null : formatCrewDuration(Math.max(0, input.nowMs - Date.parse(at)));
  const watch = viewer.kind === "reads" ? crewLockWords(viewer.lock) : null;
  const members: ReadonlyArray<CrewRunMember> = crewmates.map((crewmate) => {
    const job = crewJobLine(crewmate.jobFirstLine, crewmate.displayName);
    return {
      handle: crewmate.handle,
      name: crewmate.displayName,
      tint: crewmate.tint,
      tag: crewRoleTag(crewmate.kind, crewmate.displayName, job),
      job,
    };
  });
  const base = {
    lanes: null,
    total: 0,
    say: null,
    waits: null,
    press: null,
    menu: [],
    crew: members,
    fold: null,
    terms: null,
    goal: null,
    groups: [],
    usage: [],
    standing: null,
    end: null,
    watch,
  } satisfies Omit<CrewRunCard, "phase" | "roster">;
  // A reader who may not run the crew is offered no press.
  const press = (
    label: string,
    does: string,
    action: CrewRunPressAction,
    variant: CrewRunPress["variant"] = "primary",
    disabled = !input.ready,
  ): CrewRunPress | null =>
    !runs ||
    (action.kind === "tab" && !input.opensTab) ||
    (action.kind === "changes" && !input.opensChanges)
      ? null
      : { ...action, label, does, variant, disabled };
  const stopOf = (runId: string | undefined): ReadonlyArray<CrewRunMenuItem> =>
    runId === undefined || !input.stops
      ? []
      : [{ label: "Stop", action: { kind: "command", command: { _tag: "stop", runId } } }];

  // The pieces of the card's run and where each stands; none before its run.
  const ours = run !== null && (key === null || run.ask === key) ? run : null;
  const placed = ours === null || crew === null ? [] : placePieces(crew, ours, input);
  const onPlan = placed.filter((piece) => piece.lane !== "off");
  const of = (...kinds: ReadonlyArray<CrewMarkKind>) =>
    onPlan.filter((piece) => piece.kind !== null && kinds.includes(piece.kind));
  const leadAsks =
    ours === null || lead === undefined
      ? undefined
      : crew?.attention.find(
          (row) => row.kind === "question" && row.taskId === null && row.handle === lead.handle,
        );
  const brokenCopy = crewmates.find(
    (crewmate) => crewmate.lane !== null && crewBrokenCopyWord(crewmate.lane, mateName) !== null,
  );
  const coming = crewmates.filter(
    (crewmate) => crewmate.lane?.state === "creating" || crewmate.lane?.state === "setting-up",
  );

  // The roster: every crewmate once, in the mood of what it is at.
  const roster = (
    phase: CrewRunPhase,
    marked: { readonly late?: string | null; readonly refused?: string | null } = {},
  ): ReadonlyArray<CrewRunFace> =>
    crewmates
      .toSorted((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
      .map((crewmate) => {
        const own = (...kinds: ReadonlyArray<CrewMarkKind>) =>
          onPlan.find(
            (piece) => piece.task.owner === crewmate.handle && kinds.includes(piece.kind!),
          );
        const copy = crewmate.lane === null ? null : crewBrokenCopyWord(crewmate.lane, mateName);
        const broke = own("broke");
        const asking = own("asks");
        const building = own("builds", "waits");
        const at = (state: CrewFaceState, words: string): CrewRunFace => ({
          handle: crewmate.handle,
          name: crewmate.displayName,
          tint: crewmate.tint,
          state,
          words: `${crewmate.displayName} · ${words}`,
        });
        if (copy !== null) return at("broke", copy);
        if (broke !== undefined)
          return at("broke", `${crewReportPiece(broke.task.title).name} is stuck`);
        if (marked.refused === crewmate.handle) return at("broke", "Its copy held the start back");
        if (marked.late === crewmate.handle) return at("late", "Its copy is late");
        if (asking !== undefined)
          return at(
            runs ? "asks" : "idle",
            `Asks about ${crewReportPiece(asking.task.title).name}`,
          );
        if (leadAsks !== undefined && crewmate.handle === leadAsks.handle)
          return at(runs ? "asks" : "idle", "Asks you");
        if (crewmate.kind === "writer" && (phase === "starting" || coming.includes(crewmate)))
          return at("coming", "Getting its copy of the code");
        if (input.working.has(crewmate.handle) && phase !== "paused" && phase !== "limit")
          return at(
            "working",
            crewmate.kind === "writer" && building !== undefined
              ? `${AT_WORK.writer} ${crewReportPiece(building.task.title).name}`
              : AT_WORK[crewmate.kind],
          );
        return at("idle", crewJobLine(crewmate.jobFirstLine, crewmate.displayName));
      });

  // 1. The run ended and its report arrived: the report says how, until the card starts it again.
  const again =
    crew?.starting?.ask === key || (run?.ask === key && report !== null && run.id !== report.run);
  if (report !== null && !again) {
    const end = crewReportEnd(report, mateName);
    const endTone: CrewRunTone =
      end.tone === "added" ? "ok" : end.tone === "stopped" ? "held" : "quiet";
    if (ours === null || ours.id !== report.run || onPlan.length === 0)
      // A later run took its place on the crew: only its report is left to tell it.
      return {
        ...base,
        phase: "ended",
        roster: roster("ended"),
        say: { tone: endTone, words: end.verdict },
        fold: crewReportSaysMore(end) ? "report" : null,
        end,
      };
    const stopped = ours.state === "stopped";
    // The lanes say a Draft's pieces are in the code, and a stopped run's that it stopped.
    const drawn = end.tone === "added" || (end.tone === "stopped" && stopped);
    return {
      ...runCard(stopped ? "stopped" : "ended", ours),
      say: drawn ? null : { tone: endTone, words: end.verdict },
      end,
    };
  }

  const startPress = (label: string, disabled = !input.ready || input.draftClosed) =>
    press(
      label,
      "Opens the run's limits; Start there begins it.",
      { kind: "start" },
      "primary",
      disabled,
    );
  if (crew === null) {
    if (input.proposal === null) return null;
    // Who is on the crew is not known yet, never no one: Start waits for it.
    return {
      ...base,
      phase: "proposed",
      roster: [],
      say: proposalSay(),
      press: startPress("Start the crew…", true),
      terms: terms(null),
      goal: goalOf(),
    };
  }

  // 2. Start was pressed: the copies on their way, or late past its bound.
  if (crew.starting !== undefined && (key === null || crew.starting.ask === key)) {
    const late = startRow(crew, crew.starting.ask);
    if (late !== undefined && late.text !== null)
      return {
        ...base,
        phase: "late",
        roster: roster("late", { late: late.handle }),
        say: { tone: runs ? "waiting" : "held", words: late.text },
        waits: runs
          ? {
              kind: "late",
              count: 1,
              face: late.handle ?? lead?.handle ?? null,
              waited: since(late.at),
            }
          : null,
        press:
          crew.starting.run === undefined
            ? null
            : press(
                "Stop",
                "Ends the start; nothing was built yet.",
                { kind: "command", command: { _tag: "stop", runId: crew.starting.run } },
                "secondary",
              ),
      };
    return {
      ...base,
      phase: "starting",
      roster: roster("starting"),
      say: { tone: "busy", words: bringing(crew.starting.waiting) },
      menu: stopOf(crew.starting.run),
    };
  }

  // 3. The card's run, on the crew.
  if (ours !== null) {
    if (ours.state === "running" && onPlan.length === 0 && coming.length > 0)
      return {
        ...base,
        phase: "starting",
        roster: roster("starting"),
        say: { tone: "busy", words: bringing(coming.length) },
        menu: stopOf(ours.id),
      };
    return runCard(phaseOf(ours), ours);
  }

  // 4. No run of this card: why it did not start, else the proposal.
  if (input.proposal === null || key === null) return null;
  const refused = startRow(crew, key);
  if (refused?.text != null)
    return {
      ...base,
      phase: "refused",
      roster: roster("refused", { refused: refused.handle }),
      say: { tone: "failed", words: refused.text },
      press: startPress("Start again"),
    };
  const unavailable = (words: string): CrewRunCard => ({
    ...base,
    phase: "unavailable",
    roster: roster("unavailable"),
    say: { tone: "quiet", words },
  });
  if (crew.status === "off") return unavailable(`Crews are turned off for ${mateName}.`);
  if (crew.status === "none") return unavailable(`${mateName} has no crew yet.`);
  if (
    run !== null &&
    (run.state === "running" || run.state === "paused" || run.state === "finishing")
  )
    return {
      ...base,
      phase: "elsewhere",
      roster: roster("elsewhere"),
      say: { tone: "quiet", words: "The crew is already at work" },
    };
  if (lead === undefined)
    return unavailable(`${crewPossessive(mateName)} crew has no lead to plan it.`);
  return {
    ...base,
    phase: "proposed",
    roster: roster("proposed"),
    say: proposalSay(),
    press: startPress("Start the crew…"),
    fold: members.length === 0 ? null : "crew",
    terms: terms(run),
    goal: goalOf(),
  };

  function goalOf(): string | null {
    return input.proposal === null ? null : crewAskGoalLead(input.proposal.goal);
  }

  function proposalSay(): CrewRunSay | null {
    const why = input.proposal?.why ?? null;
    return why === null ? null : { tone: "quiet", words: why };
  }

  function terms(last: CrewRun | null): CrewRunTerms {
    // The limits the next run keeps, as the Crew tab's head says them: the last run's, else the
    // run dialog's first.
    const options = last === null ? CREW_RUN_DEFAULT_LIMITS : last.options;
    const { budgetUsd, timeLimitHours, stopAtUsagePercent } = options;
    return {
      figures: [
        crewShowsMoney(input.meter) && typeof budgetUsd === "number"
          ? { kind: "money" as const, words: `$${budgetUsd}` }
          : null,
        crewShowsPlan(input.meter) && stopAtUsagePercent !== null
          ? { kind: "plan" as const, words: `${stopAtUsagePercent} % of plan` }
          : null,
        timeLimitHours === "unlimited"
          ? null
          : { kind: "time" as const, words: `${timeLimitHours} h` },
      ].filter((figure) => figure !== null),
      rule: crewRunKeepsWords(options, input.meter, input.plan),
    };
  }

  function bringing(count: number): string {
    return count === 0 ? "Starting" : `Bringing the code to ${plural(count, "builder")}`;
  }

  function phaseOf(on: CrewRun): CrewRunPhase {
    switch (on.state) {
      case "finished":
        return "ended";
      case "stopped":
        return "stopped";
      case "finishing":
        return "finishing";
      case "paused":
        return on.reason === "budget" || on.reason === "time" || on.reason === "usage"
          ? "limit"
          : "paused";
      case "running":
        return onPlan.length === 0 ? "planning" : "running";
    }
  }

  /** The card of the run on the crew: its lanes, its sentence, its press, its fold. */
  function runCard(phase: CrewRunPhase, on: CrewRun): CrewRunCard {
    const standing = phase === "ended" ? "Finished" : phase === "stopped" ? "Stopped" : null;
    const theirReview = on.options.landing === "person" ? null : on.options.landing;
    const review = of("ready", "theirs").filter((piece) => piece.lane === "review");
    const asks = of("asks", "theirs").filter((piece) => piece.lane === "build");
    const broke = of("broke");
    const left = onPlan.filter((piece) => piece.kind !== "added").length;
    const planRow = crew!.attention.find((row) => row.kind === "plan");
    const builderAsks = asks.find((piece) => piece.row?.kind === "question");
    const question =
      builderAsks !== undefined
        ? { who: builderAsks.task.owner, row: builderAsks.row }
        : leadAsks === undefined || leadAsks.handle === null
          ? undefined
          : { who: leadAsks.handle, row: leadAsks };
    const failure = broke[0];
    const waitedFor = (pieces: ReadonlyArray<Placed>) =>
      since(
        pieces
          .map((piece) => piece.row?.at)
          .filter((at) => at !== undefined)
          .toSorted()[0],
      );
    const yours = (tone: "waiting" | "held") => (runs ? tone : "held");
    const reviewTitle =
      theirReview === "lead"
        ? `${lead?.displayName ?? "The lead"} reviews`
        : theirReview === "check"
          ? "Checks"
          : owner === null
            ? "Your review"
            : `${crewPossessive(owner)} review`;
    const lanes: ReadonlyArray<CrewRunLane> = [
      {
        id: "plan",
        title: phase === "planning" ? "Planning" : "Planned",
        tone:
          phase === "planning"
            ? lead !== undefined && input.working.has(lead.handle)
              ? "busy"
              : "quiet"
            : planRow !== undefined && phase === "running"
              ? yours("waiting")
              : "quiet",
        marks: marks(onPlan.filter((piece) => piece.lane === "plan")),
        face: phase === "planning" && lead !== undefined ? lead.handle : null,
        waited: planRow !== undefined && phase === "running" ? since(planRow.at) : null,
      },
      {
        id: "build",
        title:
          phase === "paused" || phase === "limit"
            ? "Paused"
            : phase === "stopped"
              ? "Stopped"
              : "Building",
        tone:
          phase === "stopped"
            ? "held"
            : phase === "paused" || phase === "limit"
              ? yours("waiting")
              : broke.length > 0
                ? "failed"
                : asks.length > 0
                  ? yours("waiting")
                  : of("builds").length > 0
                    ? "busy"
                    : "quiet",
        marks: marks([
          ...broke,
          ...asks,
          ...onPlan.filter(
            (piece) =>
              piece.lane === "build" && (piece.kind === "builds" || piece.kind === "waits"),
          ),
        ]),
        face: null,
        waited: question === undefined ? null : since(question.row?.at),
      },
      {
        id: "review",
        title: reviewTitle,
        tone: review.some((piece) => piece.kind === "ready")
          ? "waiting"
          : review.length > 0
            ? "held"
            : of("checking").length > 0
              ? "busy"
              : "quiet",
        marks: marks(onPlan.filter((piece) => piece.lane === "review")),
        face: null,
        waited: review.length === 0 ? null : waitedFor(review),
      },
      {
        id: "code",
        title: `In ${crewPossessive(mateName)} code`,
        tone: of("added").length > 0 ? "ok" : "quiet",
        marks: marks(of("added")),
        face: null,
        waited: null,
      },
    ];

    // The one sentence: what the lanes cannot say.
    const failureSay = (piece: Placed): string => {
      const name = crewReportPiece(piece.task.title).name;
      const row = piece.row;
      if (row === undefined) return `${name} stopped`;
      switch (row.kind) {
        case "check-failed":
          return row.text === null || row.text.trim() === ""
            ? `${name} fails its checks`
            : `${name} fails its checks: ${row.text.trim()}`;
        case "stalled":
          return row.text === null || row.text.trim() === ""
            ? `${name} isn't moving`
            : `${name} isn't moving: ${row.text.trim()}`;
        default:
          return `${name}: ${lowered(crewNeedSentence(row, crew!, mateName))}`;
      }
    };
    const copyWord =
      brokenCopy?.lane == null ? null : crewBrokenCopyWord(brokenCopy.lane, mateName);
    const say: CrewRunSay | null =
      phase === "limit" || (phase === "paused" && on.reason === "refused")
        ? {
            tone: phase === "limit" ? yours("waiting") : "failed",
            words: crewStoppedWords(on, input.plan),
          }
        : phase === "finishing"
          ? { tone: "busy", words: CREW_WRAPPING_UP }
          : standing !== null && onPlan.length === 0
            ? { tone: "quiet", words: standing }
            : phase !== "running" && phase !== "planning"
              ? null
              : question?.row?.text != null
                ? {
                    tone: yours("waiting"),
                    words: `${nameOf(question.who)} asks: ${question.row.text.trim()}`,
                  }
                : failure !== undefined
                  ? { tone: "failed", words: failureSay(failure) }
                  : copyWord !== null && brokenCopy !== undefined
                    ? { tone: "failed", words: `${brokenCopy.displayName}: ${lowered(copyWord)}` }
                    : null;

    // The one press: what waits on this reader first.
    const ready = review.filter((piece) => piece.kind === "ready");
    const firstReview = ready[0];
    const theFix = failure === undefined ? undefined : fixOf(failure);
    const copyAction =
      brokenCopy === undefined
        ? undefined
        : ({ _tag: "rebuildCopy", handle: brokenCopy.handle } as const);
    const reviewPress =
      firstReview === undefined
        ? null
        : press(
            ready.length === 1 ? "Review" : `Review ${ready.length}`,
            "Opens the first piece's changes; Add or Send back moves to the next.",
            { kind: "review", taskId: firstReview.task.id },
          );
    // A run that ended with pieces left goes on in a new run naming this card.
    const finish =
      (phase === "stopped" || phase === "ended") && left > 0 && runs
        ? {
            label: left === 1 ? "Finish the piece…" : `Finish the ${left} pieces…`,
            does: "Starts the crew again on what is left; work in the builders' copies carries on.",
          }
        : null;
    // What waits on this reader first, in this order, and the press that is about it.
    const waitingOnYou = Math.max(
      1,
      (planRow === undefined ? 0 : 1) +
        ready.length +
        of("asks").length +
        (leadAsks === undefined ? 0 : 1) +
        broke.length +
        (brokenCopy === undefined ? 0 : 1),
    );
    const waiting = (
      about: CrewRunWaitAbout,
      thePress: CrewRunPress | null,
      on: { readonly face?: string | null | undefined; readonly waited?: string | null } = {},
    ): { readonly waits: CrewRunWait; readonly press: CrewRunPress | null } => ({
      waits: {
        ...about,
        count: waitingOnYou,
        face: on.face ?? lead?.handle ?? null,
        waited: on.waited ?? null,
      },
      press: thePress,
    });
    const reviewWait = { face: firstReview?.task.owner, waited: waitedFor(ready) };
    const first =
      phase === "running" || phase === "planning"
        ? planRow !== undefined
          ? waiting(
              { kind: "plan" },
              press(
                "See the plan",
                "Opens the lead's plan in the Crew tab; Start there lets the crew build it.",
                { kind: "tab" },
              ),
              { waited: since(planRow.at) },
            )
          : firstReview !== undefined
            ? waiting({ kind: "review", pieces: ready.length }, reviewPress, reviewWait)
            : question !== undefined
              ? waiting(
                  { kind: "asks", who: nameOf(question.who) },
                  press(
                    `Answer ${nameOf(question.who)}`,
                    "Opens its question in the Crew tab, where you answer it.",
                    { kind: "tab" },
                  ),
                  { face: question.who, waited: since(question.row?.at) },
                )
              : failure !== undefined && theFix !== undefined
                ? waiting(
                    { kind: failure.row?.kind === "check-failed" ? "fails" : "stuck" },
                    press(theFix.label, theFix.does, { kind: "command", command: theFix.command }),
                    { face: failure.task.owner, waited: since(failure.row?.at) },
                  )
                : copyAction !== undefined
                  ? waiting(
                      { kind: "copy" },
                      press(CREW_CARD_WORDS.retry, "Asks for its copy of the code once more.", {
                        kind: "command",
                        command: copyAction,
                      }),
                      { face: brokenCopy?.handle },
                    )
                  : null
        : phase === "paused"
          ? waiting(
              { kind: "paused" },
              press("Resume", "The crew goes on where it was.", {
                kind: "command",
                command: { _tag: "resume", runId: on.id },
              }),
            )
          : phase === "limit"
            ? waiting(
                { kind: "limit" },
                press("Go on…", "Opens the run's limits to raise them; the crew goes on.", {
                  kind: "goOn",
                }),
              )
            : (phase === "stopped" || phase === "ended") && firstReview !== undefined
              ? waiting({ kind: "review", pieces: ready.length }, reviewPress, reviewWait)
              : null;
    const thePress: CrewRunPress | null =
      first !== null
        ? first.press
        : finish !== null
          ? press(finish.label, finish.does, { kind: "finish" }, "secondary")
          : phase === "ended" && on.draft !== undefined && of("added").length > 0
            ? press(
                "See the changes",
                "Opens the change the run made.",
                { kind: "changes", draft: { repo: on.draft.repo, number: on.draft.number } },
                "secondary",
              )
            : null;

    // What the quiet menu offers is what the Crew tab's head offers (`crewModeLine`): Stop alone
    // while a run is under way, no Pause; nothing for a run that stands paused or at a limit,
    // whose one way on is the card's press.
    const menu: ReadonlyArray<CrewRunMenuItem> =
      phase === "running" || phase === "planning"
        ? stopOf(on.id)
        : finish !== null && reviewPress !== null
          ? [{ label: finish.label, action: { kind: "finish" } }]
          : [];

    const working = crewmates.filter((crewmate) => input.working.has(crewmate.handle)).length;
    const { elapsedMs } = crewRunStanding(on, {
      workingCount: working,
      tasks: crew!.board.tasks,
      waitsOnYou: crew!.attention.length > 0,
      nowMs: input.nowMs,
    });
    return {
      ...base,
      phase,
      roster: roster(phase),
      lanes,
      total: onPlan.length,
      say,
      // A reader who may not run the crew is waited on for nothing.
      waits: runs ? (first?.waits ?? null) : null,
      press: thePress,
      menu,
      fold: placed.length === 0 ? "crew" : "pieces",
      groups: groups(phase === "stopped", theirReview),
      usage: standing === null ? crewRunLimitParts(on, elapsedMs, input.meter, input.plan) : [],
      standing,
    };
  }

  /** A broken piece's press: its row's first command, said as asking its builder. */
  function fixOf(
    piece: Placed,
  ): { readonly label: string; readonly does: string; readonly command: CrewCommand } | undefined {
    const who = nameOf(piece.task.owner);
    const row = piece.row;
    if (row === undefined)
      return {
        label: `Ask ${who} to try again`,
        does: `Queues ${crewReportPiece(piece.task.title).name} again for ${who}.`,
        command: { _tag: "taskRetry", taskId: piece.task.id },
      };
    const action = crewNeedActions(row, crew!, mateName).find((each) => each.kind === "command");
    if (action === undefined || action.kind !== "command") return undefined;
    const label =
      action.command._tag === "askFix"
        ? `Ask ${who} to fix it`
        : action.command._tag === "taskRetry" || action.command._tag === "message"
          ? `Ask ${who} to try again`
          : action.label;
    return { label, does: action.line, command: action.command };
  }

  function marks(pieces: ReadonlyArray<Placed>): ReadonlyArray<CrewRunMark> {
    return pieces.map((piece) => ({
      id: piece.task.id,
      kind: piece.kind!,
      words: [
        crewReportPiece(piece.task.title).name,
        nameOf(piece.task.owner),
        markWaits(piece),
      ].join(" · "),
      opens:
        piece.kind === "ready" && runs
          ? { kind: "review", taskId: piece.task.id }
          : input.opensTab
            ? { kind: "tab" }
            : null,
    }));
  }

  /** What a mark's piece waits for, or what it is at: the end of its tooltip. */
  function markWaits(piece: Placed): string {
    const after = dependency(piece.task);
    switch (piece.kind) {
      case "next":
        return after === null ? "To come" : `After ${after}`;
      case "builds":
        return "Being built";
      case "waits":
        return after === null ? "Waits for its builder's next turn" : `Waits for ${after}`;
      case "asks":
        return `Asks: ${piece.row?.text?.trim() ?? piece.task.question ?? ""}`;
      case "broke":
        return pieceWords(piece) ?? "Stopped";
      case "ready":
        return "Waits for your review";
      case "theirs":
        return piece.lane === "build"
          ? `Asks ${owner ?? "its owner"}`
          : `Waits for ${crewPossessive(owner ?? "its owner")} review`;
      case "checking":
        return run?.options.landing === "check"
          ? "Its checks decide"
          : `${lead?.displayName ?? "The lead"} reviews it`;
      case "added":
        return `In ${crewPossessive(mateName)} code`;
      case null:
        return "";
    }
  }

  /** The first piece it waits for that is not in the code yet, by name; `null` for none. */
  function dependency(task: CrewTask): string | null {
    const waits = task.dependsOn
      .map((id) => crew!.board.tasks.find((each) => each.id === id))
      .find(
        (each) =>
          each !== undefined &&
          each.state !== "landed" &&
          !CREW_NO_CODE_TASK_STATES.has(each.state),
      );
    return waits === undefined ? null : crewReportPiece(waits.title).name;
  }

  /** What a piece's row in the fold adds to its group's name; `null` where the group says it all. */
  function pieceWords(piece: Placed): string | null {
    const after = dependency(piece.task);
    switch (piece.kind) {
      case "ready":
      case "theirs":
        return piece.lane === "build"
          ? (piece.row?.text?.trim() ?? piece.task.question)
          : piece.row === undefined
            ? null
            : `Waiting ${since(piece.row.at) ?? ""}`;
      case "asks":
        return piece.row?.text?.trim() ?? piece.task.question;
      case "broke":
        return piece.row === undefined
          ? (piece.task.reason ?? "Stopped")
          : crewNeedSentence(piece.row, crew!, mateName);
      case "waits":
        return after === null ? null : `Waits for ${after}`;
      case "next":
        return after === null ? null : `After ${after}`;
      case "builds":
      case "checking":
      case "added":
      case null:
        return piece.lane === "off"
          ? piece.task.state === "discarded"
            ? "Taken off the plan"
            : "Nothing to add"
          : null;
    }
  }

  function groups(
    stopped: boolean,
    theirReview: "lead" | "check" | null,
  ): ReadonlyArray<CrewRunGroup> {
    const row = (piece: Placed): CrewRunPiece => {
      const { name, title } = crewReportPiece(piece.task.title);
      return {
        id: piece.task.id,
        name,
        title,
        who: piece.task.owner,
        words: pieceWords(piece),
        tone:
          piece.kind === "broke"
            ? "failed"
            : runs && (piece.kind === "ready" || piece.kind === "asks")
              ? "attention"
              : null,
      };
    };
    const at = (lane: Placed["lane"], ...kinds: ReadonlyArray<CrewMarkKind>) =>
      placed.filter((piece) => piece.lane === lane && kinds.includes(piece.kind!)).map(row);
    const all: ReadonlyArray<CrewRunGroup> = [
      {
        id: "yours",
        label: owner === null ? "Waiting on you" : `Waiting on ${owner}`,
        mark: runs ? "ready" : "theirs",
        pieces: [
          ...at("review", "ready"),
          ...(theirReview === null ? at("review", "theirs") : []),
          ...at("build", "asks", "theirs", "broke"),
        ],
      },
      {
        id: "checking",
        label: "Being checked",
        mark: "checking",
        pieces: [
          ...at("review", "checking"),
          ...(theirReview === null ? [] : at("review", "theirs")),
        ],
      },
      {
        id: "building",
        label: "Being built",
        mark: "builds",
        pieces: at("build", "builds", "waits"),
      },
      {
        id: "next",
        label: stopped ? "Not started" : "Up next",
        mark: "next",
        pieces: at("plan", "next"),
      },
      {
        id: "added",
        label: `In ${crewPossessive(mateName)} code`,
        mark: "added",
        pieces: at("code", "added"),
      },
      {
        id: "off",
        label: "Off the plan",
        mark: null,
        pieces: placed.filter((piece) => piece.lane === "off").map(row),
      },
    ];
    return all.filter((group) => group.pieces.length > 0);
  }
}

/**
 * Every piece of the card's run, where it stands: in the code, broken, to come, with its builder,
 * waiting for its review; off the plan when taken off it or closed with nothing to add.
 */
function placePieces(
  crew: CrewSnapshot,
  run: CrewRun,
  input: Pick<CrewRunCardInput, "working" | "viewer">,
): ReadonlyArray<Placed> {
  const runs = input.viewer.kind === "runs";
  const lead = crew.crewmates.find((crewmate) => crewmate.kind === "lead");
  return crewRunTasks(crew.board.tasks, run).map((task): Placed => {
    const rows = crew.attention.filter((row) => row.taskId === task.id);
    const broke = rows.find((row) => BROKE.has(row.kind));
    const at = (lane: Placed["lane"], kind: CrewMarkKind | null, row?: CrewAttention): Placed => ({
      task,
      lane,
      kind,
      row,
    });
    const counts = pieceCount(task);
    if (counts === "off") return at("off", null);
    if (counts === "code") return at("code", "added");
    if (broke !== undefined || task.state === "parked") return at("build", "broke", broke);
    if (task.state === "proposed" || task.state === "queued") return at("plan", "next");
    if (IN_REVIEW.has(task.state)) {
      const row = rows.find((each) => REVIEW_WAIT.has(each.kind));
      // A finished piece waits for the person's review, unless the run lets the lead or the checks
      // add it; one held back by the Mate's own edits waits on the person whoever reviews.
      const person = run.options.landing === "person" || task.state === "waiting-on-you";
      if (person) return at("review", runs ? "ready" : "theirs", row);
      const reviewing =
        run.options.landing === "check" || (lead !== undefined && input.working.has(lead.handle));
      return at("review", reviewing ? "checking" : "theirs", row);
    }
    const question = rows.find((row) => row.kind === "question");
    if (task.state === "blocked" && question !== undefined)
      return at("build", runs ? "asks" : "theirs", question);
    if (BUILDING.has(task.state))
      return at("build", input.working.has(task.owner) ? "builds" : "waits");
    return at("plan", "next");
  });
}
