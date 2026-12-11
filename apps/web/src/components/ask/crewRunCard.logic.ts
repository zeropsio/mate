/** The card's presentation and local presses, over shared Crew run standing. */
import type { CrewLockOwnership } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewRunPieceWords,
  crewPiecesCounted,
  crewRunStanding,
  type CrewDetailedStanding,
  type CrewRunPhase,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_PROCESS_WORDS,
  CREW_ROW_VERBS,
  CREW_RUN_PRESS,
  type CrewRunLimitPart,
  crewJobLine,
  crewLockWords,
  crewPiecesCount,
  crewRoleTag,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewAttention,
  CrewCommand,
  CrewRun,
  CrewRunEndReceipt,
  CrewSnapshot,
  Crewmate,
} from "@t3tools/contracts";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { MateTintId } from "@t3tools/shared/brand";
import { createSharer } from "@t3tools/shared/structuralSharing";

import { crewNeedActions } from "../zerops/crew/CrewRows.logic";
import { crewAskGoalLead } from "./crewAsk.logic";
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
  /** The Mate's application is known, so the change a run made can open. */
  readonly opensChanges: boolean;
}

/** What the card highlights in its notice. */
export type CrewRunTone = "quiet" | "busy" | "waiting" | "failed" | "ok" | "held";

type CrewRunProgress = NonNullable<CrewDetailedStanding["progress"]>;
export type CrewRunFace = CrewDetailedStanding["roster"][number];

/** A crewmate as the fold lists the crew: face, name, what it does. */
export interface CrewRunMember {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** What it does beside its name where its job does not say it ("Lead", "Reviews"). */
  readonly tag: string | null;
  readonly job: string;
}

type CrewRunTerms = NonNullable<CrewDetailedStanding["terms"]>;

export interface CrewRunSay {
  readonly tone: CrewRunTone;
  readonly words: string;
  /** Whose face it wears, by handle: the crewmate it is about; `null` for the run's own. */
  readonly face: string | null;
}

type CrewRunWait = NonNullable<CrewDetailedStanding["waits"]>;

/** What the card's one press does. */
export type CrewRunPressAction =
  | { readonly kind: "start" }
  | { readonly kind: "review"; readonly taskId: string }
  | { readonly kind: "command"; readonly command: CrewCommand }
  /** The run's limits, raised: the run dialog's resume. */
  | { readonly kind: "goOn" }
  /** A new run on what is left, naming the card. */
  | { readonly kind: "finish" }
  | {
      readonly kind: "changes";
      readonly draft: { readonly number: number };
    }
  /** Crew ports reserved on a dev service, and the Mate asked to declare them (`addCrewPorts`). */
  | { readonly kind: "addPorts"; readonly host: string };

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
  /** Its builder is at it now: the face works. */
  readonly busy: boolean;
  /**
   * Where it stands, in a word: "Building", "Review", "Added"; `null` on a proposed piece while its
   * plan waits for Accept, where every piece is proposed and the card's line says so.
   */
  readonly place: string | null;
  /** What it waits for, or why it stopped, past its place; `null` where the place says it all. */
  readonly words: string | null;
  /**
   * `attention` waits on this reader · `failed` broke · `busy` being built · `off` off the plan,
   * taken off it or finished with no code in · `null` at rest.
   */
  readonly tone: "attention" | "failed" | "busy" | "off" | null;
  /** What pressing it opens: the piece's review, or nothing here. */
  readonly opens: { readonly kind: "review"; readonly taskId: string } | null;
}

/**
 * A question of the crew's that waits on this reader, answered on the card: by one of the choices
 * its asker offers, else in the reader's own words.
 */
export interface CrewRunReply {
  /** The crewmate who asks, by handle. */
  readonly handle: string;
  /** The piece it is about; `null` for the lead's own question. */
  readonly taskId: string | null;
  readonly choices: ReadonlyArray<string>;
}

export interface CrewRunCard {
  readonly phase: CrewRunPhase;
  readonly phaseWords: string | null;
  readonly progressWords: string | null;
  /** The crew's own name, beside its faces; `null` while its feed names none. */
  readonly crewName: string | null;
  /** The crew, the lead first: each face in the mood of what it is at. */
  readonly roster: ReadonlyArray<CrewRunFace>;
  /** From the lead's planning on; `null` before a plan, or for a run only its report tells. */
  readonly progress: CrewRunProgress | null;
  /**
   * What the count cannot say while nothing waits on this reader: a proposal's why, the copies on
   * their way, how a run ended, a colleague's view of a question; `null` where it says it all.
   */
  readonly say: CrewRunSay | null;
  /** What waits on this reader first; `null` for nothing, and for a reader who may not act. */
  readonly waits: CrewRunWait | null;
  readonly press: CrewRunPress | null;
  /** A second press beside it, where what waits offers two (Let it, Not now); `null` for none. */
  readonly beside: CrewRunPress | null;
  /** A question of the crew's this reader answers here, in the press's place; `null` for none. */
  readonly reply: CrewRunReply | null;
  /** The quiet ways on, behind ···. */
  readonly menu: ReadonlyArray<CrewRunMenuItem>;
  /** Who is on the crew, for the fold before any piece exists. */
  readonly crew: ReadonlyArray<CrewRunMember>;
  /**
   * What the fold holds: who is on the crew (a proposal, the lead planning), every piece by name,
   * or where the pieces of a run only its report tells are now; `null`: no fold.
   */
  readonly fold: "crew" | "pieces" | "report" | null;
  /** The fold stands open unasked: the plan its Accept is for waits on this reader. */
  readonly unfolds: boolean;
  /** The limits a proposal keeps; `null` once it is no proposal. */
  readonly terms: CrewRunTerms | null;
  /** What the proposal gives the crew to do, before its first heading; `null` once it is none. */
  readonly goal: string | null;
  /** Every piece of the run, what waits on this reader first, then by where it stands. */
  readonly pieces: ReadonlyArray<CrewRunPiece>;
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

type Placed = CrewDetailedStanding["pieces"][number];

const KIND_ORDER: ReadonlyArray<Crewmate["kind"]> = ["lead", "writer", "reader"];

/** What a run is read from where no card stands: the card's input without a card's own. */
export type CrewRunNowInput = Omit<CrewRunCardInput, "key" | "proposal" | "report" | "draftClosed">;

/**
 * The crew's current run as a card would draw it, whichever card named it, for a surface that
 * stands for no card (the conversation's header): its start, its count, its sentence, what waits
 * on the reader and its press; `null` while the crew has no run and none is starting.
 */
export function crewRunNow(input: CrewRunNowInput): CrewRunCard | null {
  return crewRunCard({ ...input, key: null, proposal: null, report: null, draftClosed: false });
}

/**
 * A surface's reader of its run's card: each new answer shared with the last, so a card read again
 * from a crew that says the same — re-read, joined anew to threads that changed elsewhere — is the
 * card already drawn, and nothing on it is drawn again. The card is plain data for this: every
 * figure in it moves only as fast as what it says (a wait's length by the minute).
 */
export const crewRunCardSharer = (): ((card: CrewRunCard | null) => CrewRunCard | null) =>
  createSharer<CrewRunCard | null>();

export function crewRunCard(input: CrewRunCardInput): CrewRunCard | null {
  const { crew, key, report, mateName, viewer } = input;
  const runs = viewer.kind === "runs";
  const owner = viewer.kind === "reads" ? (viewer.owner ?? "its owner") : null;
  const crewmates = crew?.crewmates ?? [];
  const nameOf = (handle: string | null): string =>
    crewmates.find((crewmate) => crewmate.handle === handle)?.displayName ?? "The crew";
  const watch = viewer.kind === "reads" ? crewLockWords(viewer.lock) : null;
  const standing = crewRunStanding(
    {
      snapshot: crew,
      ...(key === null
        ? {}
        : {
            card: {
              ask: key,
              proposes: input.proposal !== null,
              ...(report === null ? {} : { report }),
            },
          }),
      mateName,
      nowMs: input.nowMs,
      working: input.working,
      acts: runs,
      meter: input.meter,
      plan: input.plan,
      canFix: (need) => fixOf(null, need) !== undefined,
    },
    crew?.run ?? null,
  );
  const { phase, ownRun, ownStart, phaseWords, progressWords, pieces: placed, waits } = standing;
  if (phase === null) return null;
  const orderOf = (handle: string) => {
    const mate = crewmates.find((each) => each.handle === handle);
    return mate === undefined ? KIND_ORDER.length : KIND_ORDER.indexOf(mate.kind);
  };
  const roster = standing.roster.toSorted((a, b) => orderOf(a.handle) - orderOf(b.handle));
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
    phase,
    phaseWords,
    progressWords,
    crewName: crew?.crew?.name ?? null,
    roster,
    progress: null,
    say: null,
    waits: null,
    press: null,
    beside: null,
    reply: null,
    menu: [],
    crew: members,
    fold: null,
    unfolds: false,
    terms: null,
    goal: null,
    pieces: [],
    usage: [],
    standing: null,
    end: null,
    watch,
  } satisfies CrewRunCard;
  // A reader who may not run the crew is offered no press.
  const press = (
    label: string,
    does: string,
    action: CrewRunPressAction,
    variant: CrewRunPress["variant"] = "primary",
    disabled = !input.ready,
  ): CrewRunPress | null =>
    !runs || (action.kind === "changes" && !input.opensChanges)
      ? null
      : { ...action, label, does, variant, disabled };
  const stopOf = (runId: string | undefined): ReadonlyArray<CrewRunMenuItem> =>
    runId === undefined || !input.stops
      ? []
      : [
          {
            label: CREW_RUN_PRESS.stop,
            action: { kind: "command", command: { _tag: "stop", runId } },
          },
        ];

  const startPress = (label: string, disabled = !input.ready || input.draftClosed) =>
    press(label, CREW_RUN_PRESS.startLine, { kind: "start" }, "primary", disabled);
  const notice = (words: string | null, tone: CrewRunTone): CrewRunSay | null =>
    words === null ? null : { words, tone, face: standing.sayFace };

  const end = standing.reported && report !== null ? crewReportEnd(report, mateName) : null;
  const endNotice =
    end === null
      ? null
      : notice(
          end.verdict,
          end.tone === "added" ? "ok" : end.tone === "stopped" ? "held" : "quiet",
        );
  if (end !== null && (ownRun === null || standing.progress === null)) {
    return { ...base, say: endNotice, fold: crewReportSaysMore(end) ? "report" : null, end };
  }
  switch (phase) {
    case "proposed":
      return {
        ...base,
        say: notice(input.proposal?.why ?? null, "quiet"),
        press: startPress(CREW_RUN_PRESS.start),
        terms: standing.terms,
        goal: input.proposal === null ? null : crewAskGoalLead(input.proposal.goal),
        fold: members.length === 0 ? null : "crew",
      };
    case "unavailable":
    case "elsewhere":
      return { ...base, say: notice(standing.say, "quiet") };
    case "refused":
      return {
        ...base,
        say: notice(standing.say, "failed"),
        press: startPress(CREW_RUN_PRESS.startAgain),
      };
    case "starting":
      return {
        ...base,
        say: notice(standing.say, "busy"),
        menu: stopOf(ownStart?.run ?? ownRun?.id),
      };
    case "late":
      return {
        ...base,
        waits,
        say: waits === null ? notice(standing.say, "held") : null,
        press:
          ownStart?.run === undefined
            ? null
            : press(
                CREW_RUN_PRESS.stop,
                CREW_RUN_PRESS.stopStartLine,
                { kind: "command", command: { _tag: "stop", runId: ownStart.run } },
                "secondary",
              ),
      };
    default:
      return ownRun === null ? null : runCard(ownRun);
  }

  function runCard(on: CrewRun): CrewRunCard {
    const finished = phase === "stopped" || phase === "ended";
    const left =
      standing.progress === null ? 0 : standing.progress.total - standing.progress.inCode;
    const finish =
      finished && left > 0 && runs
        ? {
            label: CREW_RUN_PRESS.finish,
            does: CREW_RUN_PRESS.finishLine,
          }
        : null;
    const waitPress = (): CrewRunPress | null => {
      if (waits === null) return null;
      switch (waits.kind) {
        // The plan's pieces stand in the fold, open while it waits; Accept starts them all.
        case "plan": {
          const [first, ...rest] = placed
            .filter(({ task }) => task.state === "proposed")
            .map(({ task }) => task.id);
          return first === undefined
            ? null
            : press(WORK_PRESS_WORDS.accept, CREW_PROCESS_WORDS.acceptPlanTip, {
                kind: "command",
                command: { _tag: "planAccept", taskIds: [first, ...rest] },
              });
        }
        // A question is answered by its own reply, in the press's place.
        case "asks":
          return null;
        // Let it, its row's first act; Not now stands beside it (`besidePress`).
        case "dev": {
          const [allow] = devActs();
          return allow === undefined
            ? null
            : press(allow.label, allow.line, { kind: "command", command: allow.command });
        }
        // A builder with no crew port: its service gets more, which its Mate declares.
        case "port":
          return press(CREW_RUN_PRESS.addPorts, CREW_RUN_PRESS.addPortsLine(waits.host), {
            kind: "addPorts",
            host: waits.host,
          });
        case "review":
          return waits.taskId === null
            ? null
            : press(CREW_RUN_PRESS.accept(waits.pieces), CREW_RUN_PRESS.acceptLine, {
                kind: "review",
                taskId: waits.taskId,
              });
        case "fails":
        case "stuck": {
          const piece = placed.find(({ task }) => task.id === waits.taskId);
          const fix = fixOf(piece?.task ?? null, piece?.need);
          return fix === undefined
            ? null
            : press(fix.label, fix.does, { kind: "command", command: fix.command });
        }
        case "copy":
          return waits.face === null
            ? null
            : press(CREW_ROW_VERBS.rebuildCopy, CREW_RUN_PRESS.copyLine, {
                kind: "command",
                command: { _tag: "rebuildCopy", handle: waits.face },
              });
        case "paused":
          return press(CREW_RUN_PRESS.resume, CREW_RUN_PRESS.resumeLine, {
            kind: "command",
            command: { _tag: "resume", runId: on.id },
          });
        case "limit":
          return press(CREW_RUN_PRESS.goOn, CREW_RUN_PRESS.goOnLine, {
            kind: "goOn",
          });
        case "late":
          return null;
      }
    };
    // Every piece in with nothing asked: its lead finishes the run, or with no lead the reader does.
    const leads = crewmates.some((crewmate) => crewmate.kind === "lead");
    const finishRun: CrewRunPressAction = {
      kind: "command",
      command: { _tag: "finish", runId: on.id },
    };
    const allIn = phase === "running" && standing.allIn;
    const thePress =
      waits !== null
        ? waitPress()
        : allIn && !leads
          ? press(
              CREW_PROCESS_WORDS.finishRun,
              CREW_PROCESS_WORDS.finishRunTip(mateName),
              finishRun,
            )
          : finish !== null
            ? press(finish.label, finish.does, { kind: "finish" }, "secondary")
            : phase === "ended" && on.draft !== undefined && (standing.progress?.inCode ?? 0) > 0
              ? press(
                  CREW_RUN_PRESS.changes,
                  CREW_RUN_PRESS.changesLine,
                  { kind: "changes", draft: { number: on.draft.number } },
                  "secondary",
                )
              : null;
    // A run that waits can be stopped as one that runs can: paused by a person, at a limit, or
    // because a login it needs is not signed in, Resume must never be its only way on.
    const stoppable =
      phase === "running" || phase === "planning" || phase === "paused" || phase === "limit";
    const menu: ReadonlyArray<CrewRunMenuItem> = stoppable
      ? [
          // Should its lead not finish a run with every piece in, the reader may.
          ...(allIn && leads && runs
            ? [{ label: CREW_PROCESS_WORDS.finishRun, action: finishRun }]
            : []),
          ...stopOf(on.id),
        ]
      : finish !== null && waits?.kind === "review"
        ? [{ label: finish.label, action: { kind: "finish" } }]
        : [];
    const say =
      waits !== null
        ? null
        : end !== null
          ? end.tone === "added" || (end.tone === "stopped" && phase === "stopped")
            ? null
            : endNotice
          : notice(
              standing.say,
              phase === "finishing"
                ? "busy"
                : phase === "limit"
                  ? "held"
                  : phase === "paused"
                    ? "failed"
                    : standing.sayFace === null
                      ? "quiet"
                      : standing.roster.find((face) => face.handle === standing.sayFace)?.state ===
                          "broke"
                        ? "failed"
                        : "held",
            );
    return {
      ...base,
      progress: standing.runProgress,
      say,
      waits,
      press: thePress,
      beside: besidePress(),
      reply: replyOf(),
      menu,
      fold: placed.length === 0 ? "crew" : "pieces",
      unfolds: waits?.kind === "plan" && thePress !== null,
      pieces: pieceRows(phase === "stopped"),
      usage: finished ? [] : standing.limits.parts,
      standing: finished ? phaseWords : null,
      end,
    };
  }

  /** What stands beside the press: a dev service's ask's second act, Not now. */
  function besidePress(): CrewRunPress | null {
    if (waits?.kind !== "dev") return null;
    const [, notNow] = devActs();
    return notNow === undefined
      ? null
      : press(notNow.label, notNow.line, { kind: "command", command: notNow.command }, "secondary");
  }

  /** The question that waits on this reader, as its reply answers it. */
  function replyOf(): CrewRunReply | null {
    if (waits?.kind !== "asks") return null;
    const need = crew?.attention.find((row) => row.id === waits.needId);
    if (need?.handle == null) return null;
    return { handle: need.handle, taskId: need.taskId, choices: need.choices ?? [] };
  }

  /** The presses a need offers, as its row on the Crew tab offers them, in its order. */
  function needCommands(need: NonNullable<Parameters<typeof fixOf>[1]>) {
    if (crew === null) return [];
    return crewNeedActions(need, crew, mateName).flatMap((act) =>
      act.kind === "command" ? [act] : [],
    );
  }

  /** The presses a dev service's ask offers: Let it first, Not now after it. */
  function devActs() {
    const need = crew?.attention.find((row) => row.id === waits?.needId);
    return need === undefined ? [] : needCommands(need);
  }

  /** A broken piece's press: its row's first command, said as asking its builder. */
  function fixOf(
    task: Placed["task"] | null,
    need: CrewAttention | undefined,
  ): { readonly label: string; readonly does: string; readonly command: CrewCommand } | undefined {
    const who = nameOf(task?.owner ?? need?.handle ?? null);
    if (need === undefined)
      return task === null
        ? undefined
        : {
            label: CREW_RUN_PRESS.retry(who),
            does: CREW_RUN_PRESS.retryLine(who, crewReportPiece(task.title).name),
            command: { _tag: "taskRetry", taskId: task.id },
          };
    const [action] = needCommands(need);
    if (action === undefined) return undefined;
    const label =
      action.command._tag === "askFix"
        ? WORK_PRESS_WORDS.fix(who)
        : action.command._tag === "taskRetry" || action.command._tag === "message"
          ? CREW_RUN_PRESS.retry(who)
          : action.label;
    return { label, does: action.line, command: action.command };
  }

  /** A piece's words; a proposed piece says no word while its plan waits for Accept. */
  function pieceWords(piece: Placed, stopped: boolean): Pick<CrewRunPiece, "place" | "words"> {
    const words = crewRunPieceWords(piece, crew!, mateName, input.nowMs, owner, stopped);
    return waits?.kind === "plan" && piece.task.state === "proposed"
      ? { ...words, place: null }
      : words;
  }

  /** Every piece as a row: what waits on this reader first, then by where it stands. */
  function pieceRows(stopped: boolean): ReadonlyArray<CrewRunPiece> {
    const order = (piece: Placed): number =>
      piece.lane === "off"
        ? 9
        : piece.kind === "ready" || piece.kind === "asks" || piece.kind === "broke"
          ? 0
          : piece.kind === "theirs"
            ? 1
            : piece.kind === "checking"
              ? 2
              : piece.kind === "builds"
                ? 3
                : piece.kind === "waits"
                  ? 4
                  : piece.kind === "next"
                    ? 5
                    : 6;
    return placed
      .toSorted((a, b) => order(a) - order(b))
      .map((piece) => {
        const { name, title } = crewReportPiece(piece.task.title);
        return {
          id: piece.task.id,
          name,
          title,
          who: piece.task.owner,
          busy: piece.kind === "builds",
          ...pieceWords(piece, stopped),
          tone:
            piece.kind === "broke"
              ? "failed"
              : runs && (piece.kind === "ready" || piece.kind === "asks")
                ? "attention"
                : piece.kind === "builds"
                  ? "busy"
                  : piece.lane === "off"
                    ? "off"
                    : null,
          opens: piece.kind === "ready" && runs ? { kind: "review", taskId: piece.task.id } : null,
        };
      });
  }
}

/**
 * How far a run is, on one line: its pieces in the Mate's code against its pieces ("10 of 11
 * pieces", "in Juno's code"), then the run's state in a word — "Finished", "Paused" — or, while it
 * works, how many pieces are being built. A run of one piece (`crewPiecesCounted`), and one that
 * stopped or ended with none in the Mate's code, the state alone: a count of nothing done says
 * nothing a person needs. `null` for a card with no run, or nothing to say.
 */
export interface CrewRunProgressLine {
  readonly meter: {
    readonly inCode: number;
    readonly total: number;
    /** What is counted: "1 of 3 pieces". */
    readonly count: string;
  } | null;
  /** Where the pieces counted are: "in Juno's code". */
  readonly place: string;
  readonly state: string | null;
}

export function crewRunProgressLine(card: CrewRunCard): CrewRunProgressLine | null {
  const progress = card.progress;
  if (progress === null) return null;
  const state = card.progressWords;
  const over = card.phase === "stopped" || card.phase === "ended";
  const counted = crewPiecesCounted(progress.inCode, progress.total);
  const meter =
    counted === null || (over && counted.done === 0)
      ? null
      : {
          inCode: counted.done,
          total: counted.total,
          count: crewPiecesCount(counted.done, counted.total),
        };
  if (meter === null && state === null) return null;
  return { meter, place: progress.place, state };
}

/**
 * The one row under a run's head: what waits on the reader, by whom it is about, in its own words
 * where they say more than what it is ("Pax asks: …"), else the card's sentence; `null` for none.
 */
export function crewRunNotice(card: CrewRunCard): CrewRunSay | null {
  const waits = card.waits;
  // Said once: a sentence the progress line already ends in is not said again under it.
  if (waits === null)
    return card.say !== null && card.say.words === crewRunProgressLine(card)?.state
      ? null
      : card.say;
  return { tone: "waiting", words: waits.detail ?? waits.words, face: waits.face };
}
