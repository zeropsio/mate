/**
 * Choices among a Mate's several crews: the id a new crew is written under, the crewmates a seat
 * may take from the Mate's other crews, the crew the Mate's card offers for a task, the crew a
 * crew-run card is for, how a crew holds a Board task, and the crews' runs a conversation draws as
 * cards of their own.
 *
 * Pure: every fact arrives from the crews' snapshots and the Mate's crewmates.
 */
import type {
  CrewAttention,
  CrewCopyHolds,
  CrewCopyShown,
  CrewMemberKind,
  CrewRun,
  CrewRunEndReceipt,
  CrewSnapshot,
  CrewTask,
} from "@t3tools/contracts";

import type { ProcessCrew } from "../work/processSteps.ts";
import { crewPieceRead } from "./crewPieceStands.ts";
import { crewRunRead } from "./crewRunStanding.ts";
import { crewNeedActOf, crewNeedOf } from "./crewTabLine.ts";
import { crewOf } from "./crewWork.ts";
import { crewDefaultName, type crewNeedAct } from "./phrases.ts";

/**
 * How a crew holds a Board task, as its snapshot says: its start waits up next for it, which
 * *Put back* drops (`dropUpNext`), or its run works it, which only its Stop ends: a run that is
 * on, or a start still bringing its copies to its code, or waiting on its Mate to clear one
 * (`CrewRunStarting`); `null` where it holds none.
 */
export type CrewTaskHeld =
  | { readonly kind: "up-next" }
  | { readonly kind: "run"; readonly runId: string }
  | null;

export function crewHoldOf(
  crew: Pick<CrewSnapshot, "upNext" | "run" | "starting">,
  taskId: string,
): CrewTaskHeld {
  if (crew.upNext?.from?.task === taskId) return { kind: "up-next" };
  const starting = crew.starting;
  if (starting?.task === taskId && starting.run !== undefined) {
    return { kind: "run", runId: starting.run };
  }
  const run = crewRunRead(crew).active;
  return run?.from?.task === taskId ? { kind: "run", runId: run.id } : null;
}

/**
 * Which of a Mate's crews holds a Board task, as every surface of the task names it (its Board row,
 * its sheet, its folded Up next row in the chat): the crew whose run works it, with the first thing
 * it waits on the reader for in the words the menu's Needs you says it in (`need`), or the crew
 * whose start waits up next for it, behind the crew of the Mate at work (`after`, `null` while
 * none is); `null` where none of them holds it (`crewHoldOf`).
 */
export type CrewOnTask =
  | { readonly kind: "works"; readonly crew: string; readonly need: string | null }
  | { readonly kind: "up-next"; readonly crew: string; readonly after: string | null };

/** A crew of the Mate as `crewOnTask` reads it: its feed's snapshot. */
export type CrewOnTaskInput = Pick<
  CrewSnapshot,
  "crew" | "upNext" | "run" | "starting" | "attention" | "crewmates"
>;

export function crewOnTask(
  crews: ReadonlyArray<CrewOnTaskInput>,
  taskId: string,
): CrewOnTask | null {
  const nameOf = (crew: CrewOnTaskInput) => crew.crew?.name || crewDefaultName(1);
  for (const crew of crews) {
    const held = crewHoldOf(crew, taskId);
    if (held === null) continue;
    if (held.kind === "run") {
      return {
        kind: "works",
        crew: nameOf(crew),
        need: crewNeedOf(crew.attention, crew.crewmates),
      };
    }
    const working = crews.find((other) => crewRunRead(other).open);
    return {
      kind: "up-next",
      crew: nameOf(crew),
      after: working === undefined ? null : nameOf(working),
    };
  }
  return null;
}

/**
 * The crew that holds a Board task (`crewHoldOf`), as the task's sheet draws it: who works it (its
 * lead and builders, faces first), and, while its run works it, the run whose card in its
 * conversation answers what waits, and the first thing that waits on the reader as its act.
 * `null` where none of them holds it.
 */
export interface CrewOnTaskSheet {
  readonly crew: ProcessCrew;
  readonly run: Pick<CrewRun, "id" | "ask" | "from"> | null;
  readonly need: ReturnType<typeof crewNeedAct> | null;
}

export function crewOnTaskSheet(
  crews: ReadonlyArray<CrewOnTaskInput>,
  taskId: string,
): CrewOnTaskSheet | null {
  for (const crew of crews) {
    const held = crewHoldOf(crew, taskId);
    if (held === null) continue;
    // A start that has not begun has no run of its own yet: the crew's last one is another's.
    const works = held.kind === "run" && crew.run?.id === held.runId ? crew.run : null;
    return {
      crew: { ...crewOf(crew), name: crew.crew?.name || crewDefaultName(1) },
      run: works,
      need: works === null ? null : crewNeedActOf(crew.attention, crew.crewmates),
    };
  }
  return null;
}

/**
 * The name a crew made without one takes: "Crew", else the first of "Crew 2", "Crew 3" … that no
 * other crew of the Mate holds, so no two of its crews are called the same.
 */
export function crewNameFor(taken: ReadonlyArray<string>): string {
  const held = new Set(taken.map((name) => name.trim().toLowerCase()));
  for (let count = 1; ; count += 1) {
    const name = crewDefaultName(count);
    if (!held.has(name.toLowerCase())) return name;
  }
}

/**
 * Who a crew's "+" seat offers before New crewmate: the Mate's crewmates not seated in this crew
 * yet, in the Mate's order. A crewmate may sit in several crews.
 */
export function crewSeatCandidates<C extends { readonly handle: string }>(
  crewmates: ReadonlyArray<C>,
  seated: ReadonlyArray<string>,
): ReadonlyArray<C> {
  return crewmates.filter((crewmate) => !seated.includes(crewmate.handle));
}

/**
 * Of a crew's crewmates (`handles`), those no other of the Mate's crews seats (`others`, each
 * crew's seated handles): a crewmate lives while a crew seats it, so these go from the Mate with
 * this crew, or with their removal from it.
 */
export function crewmatesOnlyHere(
  handles: ReadonlyArray<string>,
  others: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<string> {
  const elsewhere = new Set(others.flat());
  return handles.filter((handle) => !elsewhere.has(handle));
}

/** A seat of a crew's line-up as two line-ups are compared: who it is for and what it runs on. */
export interface CrewAskSeatOf {
  readonly kind: CrewMemberKind;
  /** The login it runs on; `undefined` where a proposed one names none this Mate knows. */
  readonly login: string | undefined;
}

/** One of the Mate's crews as a crew ask's card weighs it. */
export interface CrewAskChoice {
  readonly crewId: string;
  /** The crew as it stands (the Mate applied it); `null`: a home written and never made. */
  readonly standing: {
    readonly name: string;
    /** The card whose press made it (`CrewSummary.ask`). */
    readonly ask: string | undefined;
    readonly seats: ReadonlyArray<CrewAskSeatOf>;
  } | null;
  /** Its feed has not answered yet: it may stand, so it is no home never made. */
  readonly unread?: true;
}

/** The crew a crew ask's card is for (`crewAskCrewOf`). */
export type CrewAskCrew =
  /** Its own press made it. */
  | { readonly kind: "made"; readonly crewId: string }
  /** Its fence names a crew that stands, as it stands: the card offers that crew. */
  | { readonly kind: "standing"; readonly crewId: string }
  /**
   * The crew its fence proposes does not stand: the card proposes it, new beside the Mate's
   * crews. `home` is the newest home on the Mate that was never made (the card's own Edit may have
   * written its crew there, and a Mate with no crew has its first), `null` where every one stands.
   */
  | { readonly kind: "new"; readonly home: string | null };

/** The same seats, whoever sits in them: each kind's count, and each named login matched once. */
function sameLineUp(
  stands: ReadonlyArray<CrewAskSeatOf>,
  asked: ReadonlyArray<CrewAskSeatOf>,
): boolean {
  if (stands.length !== asked.length) return false;
  const left = stands.map((seat) => `${seat.kind}:${seat.login ?? ""}`);
  // A proposed seat that names a login takes a standing seat on it; one that names none takes
  // any seat of its kind that is left.
  for (const seat of asked.filter((asked) => asked.login !== undefined)) {
    const at = left.indexOf(`${seat.kind}:${seat.login}`);
    if (at === -1) return false;
    left.splice(at, 1);
  }
  for (const seat of asked.filter((asked) => asked.login === undefined)) {
    const at = left.findIndex((key) => key.startsWith(`${seat.kind}:`));
    if (at === -1) return false;
    left.splice(at, 1);
  }
  return true;
}

/**
 * The crew a crew ask's card nobody holds yet (`crewTaskCardHold`) is for. A crew ask proposes a
 * crew, and a Mate has several: the card offers a standing crew only where its fence names that
 * crew (by the name the person sees, any case) with the line-up it stands in; any other fence
 * proposes its own crew, which Create makes beside those that stand. The crew its own press made
 * is its crew whatever it is called now.
 */
export function crewAskCrewOf(
  crews: ReadonlyArray<CrewAskChoice>,
  ask: {
    readonly key: string;
    readonly name: string | undefined;
    readonly seats: ReadonlyArray<CrewAskSeatOf>;
  },
): CrewAskCrew {
  const made = crews.find((crew) => crew.standing?.ask === ask.key);
  if (made !== undefined) return { kind: "made", crewId: made.crewId };
  const called = ask.name?.trim().toLowerCase();
  const named = crews.find(
    (crew) =>
      crew.standing !== null &&
      called !== undefined &&
      crew.standing.name.trim().toLowerCase() === called &&
      sameLineUp(crew.standing.seats, ask.seats),
  );
  if (named !== undefined) return { kind: "standing", crewId: named.crewId };
  const homes = crews.filter((crew) => crew.standing === null && crew.unread !== true);
  return { kind: "new", home: homes.at(-1)?.crewId ?? null };
}

/** A crew of the Mate as a task's card reads it: its feed's snapshot, by its id. */
export interface CrewRunChoice {
  readonly crewId: string;
  readonly snapshot: Pick<
    CrewSnapshot,
    "status" | "crew" | "run" | "starting" | "upNext" | "missedTurn"
  > | null;
  /** Its feed has not answered yet: nothing is known of what it holds. */
  readonly unread?: true;
}

/** The crew a crew-run card is for (`crewRunCrewOf`). */
export type CrewRunCrew =
  | { readonly kind: "crew"; readonly crewId: string }
  /** No crew of the Mate stands: the card says so. */
  | { readonly kind: "none" }
  /** The card cannot tell: it names the crews that stand, and the person picks one. */
  | {
      readonly kind: "pick";
      readonly crews: ReadonlyArray<{ readonly crewId: string; readonly name: string }>;
    };

/**
 * What holds a task's card in a conversation (a `crew-ask` or a `crew-run` fence's), by the card's
 * key, one answer for every host that draws one (`crewTaskCardHold`). A task's card is the task's
 * for good: once a crew took it, it never offers again, whatever the crew says of itself now.
 */
export type CrewTaskCardHold =
  /**
   * An end report in the conversation names the card: the report alone settles it, whatever crews
   * stand, were removed or renamed, or took other tasks since. `crewId`: the crew it names, which
   * may be gone; `null` for a report that names none.
   */
  | { readonly kind: "ended"; readonly crewId: string | null }
  /** One of the Mate's crews has a run or a start that names the card: the card follows that crew. */
  | { readonly kind: "taken"; readonly crewId: string }
  /**
   * One of the Mate's crews has the card's start up next, waiting out another crew's turn:
   * `behind`, that crew's name where the Mate says it.
   */
  | { readonly kind: "upNext"; readonly crewId: string; readonly behind: string | null }
  /**
   * One of the Mate's crews had the card's start up next, and when its turn came the start could
   * not begin, so the crew dropped it (`CrewSnapshot.missedTurn`): the card offers that crew again
   * and says so, never a fresh offer.
   */
  | { readonly kind: "missed"; readonly crewId: string }
  /**
   * The crew the card created stands, with no run, start or report naming the card: its start
   * never took, so the crew is a standing crew the card offers (Start with it), never Create again.
   */
  | { readonly kind: "made"; readonly crewId: string }
  /**
   * Nobody started the card, and a later card in its conversation is for the same crew: the Mate
   * proposed it again there (the person asked it to change something), so this one offers nothing.
   */
  | { readonly kind: "proposedAgain" }
  /**
   * No crew read so far holds the card, and a crew of the Mate is still to be read: it may hold
   * it, so the card offers nothing yet.
   */
  | { readonly kind: "unread" }
  /** No crew and no report names the card: it is an offer, by its fence's own rules. */
  | { readonly kind: "offer" };

/**
 * What holds a task's card: a start up next that names it, else a start that names it, else a run
 * that names it and is not the run its report already ended (a new run on what was left follows
 * the card again), else its end report, else a later card for its crew (`proposedAgain`), else
 * nothing yet while a crew of the Mate is unread (`unread`), else a turn it missed, else the crew
 * it created, else nothing. A crew with a task cannot be removed, so
 * a card taken with no report always still has its crew.
 */
export function crewTaskCardHold(
  crews: ReadonlyArray<CrewRunChoice>,
  key: string,
  report: Pick<CrewRunEndReceipt, "run" | "crew"> | null,
  /** A later card in the card's conversation is for the same crew (`crewCardAnswers`). */
  proposedAgain: boolean,
): CrewTaskCardHold {
  const waits = crews.find(({ snapshot }) => snapshot?.upNext?.ask === key);
  if (waits !== undefined)
    return { kind: "upNext", crewId: waits.crewId, behind: waits.snapshot?.upNext?.behind ?? null };
  const starts = crews.find(({ snapshot }) => snapshot?.starting?.ask === key);
  if (starts !== undefined) return { kind: "taken", crewId: starts.crewId };
  const runs = crews.find(({ snapshot }) => snapshot?.run?.ask === key);
  if (runs !== undefined && (report === null || runs.snapshot?.run?.id !== report.run))
    return { kind: "taken", crewId: runs.crewId };
  if (report !== null) return { kind: "ended", crewId: report.crew ?? runs?.crewId ?? null };
  if (proposedAgain) return { kind: "proposedAgain" };
  if (crews.some((crew) => crew.unread === true)) return { kind: "unread" };
  const missed = crews.find(({ snapshot }) => snapshot?.missedTurn?.ask === key);
  if (missed !== undefined) return { kind: "missed", crewId: missed.crewId };
  const made = crews.find(
    ({ snapshot }) => snapshot?.status === "applied" && snapshot.crew?.ask === key,
  );
  return made === undefined ? { kind: "offer" } : { kind: "made", crewId: made.crewId };
}

/**
 * What holds a card, from what held it at its last answer and what does now: a crew the Mate only
 * just made is on its list before its own feed answers, and until it does the card stands as it
 * stood, since `unread` says nothing against it.
 */
export const crewTaskCardHeld = (
  stood: CrewTaskCardHold | null,
  now: CrewTaskCardHold,
): CrewTaskCardHold => (now.kind === "unread" && stood !== null ? stood : now);

/**
 * The crew a crew-run card nobody holds yet (`crewTaskCardHold`) offers: the one the person picked
 * on it; else the one its fence names, by the name the person sees (any case); a fence that names
 * none is for the crew at work, else the Mate's only crew that stands. With none standing it is for
 * none; with several, or none called as the fence names, the person picks among those that stand.
 * A home never made is no crew to pick.
 */
export function crewRunCrewOf(
  crews: ReadonlyArray<CrewRunChoice>,
  ask: { readonly crew: string | undefined },
  picked: string | null,
): CrewRunCrew {
  const standing = crews.flatMap(({ crewId, snapshot }) =>
    snapshot?.status === "applied" && snapshot.crew !== null
      ? [
          {
            crewId,
            name: snapshot.crew.name,
            atWork: crewRunRead(snapshot).open,
          },
        ]
      : [],
  );
  if (standing.length === 0) return { kind: "none" };
  const named = ask.crew?.trim().toLowerCase();
  const chosen =
    standing.find((crew) => crew.crewId === picked) ??
    (named === undefined
      ? (standing.find((crew) => crew.atWork) ?? (standing.length === 1 ? standing[0] : undefined))
      : standing.find((crew) => crew.name.trim().toLowerCase() === named));
  return chosen !== undefined
    ? { kind: "crew", crewId: chosen.crewId }
    : { kind: "pick", crews: standing.map(({ crewId, name }) => ({ crewId, name })) };
}

/** A crew's run as the conversation it reports to draws it: a card of its own. */
export interface CrewRunHere {
  /** The run's id: its card's. */
  readonly runId: string;
  /** The crew it is of, as its feed is read (`""` for a Mate's one crew). */
  readonly crewId: string;
  /** The Board task it works, whose chapter holds its card; `null` for a run for no task. */
  readonly taskId: string | null;
  /** The take of the task its start named; `null` where it named none (an older Mate's). */
  readonly take: number | null;
  /** The crew's brief's title: the card's name while its Board task is unread or for a run for none. */
  readonly title: string;
  /** When it started. */
  readonly startedAt: string;
  /** It runs, or waits on the person: its card and its Stop stay in reach. */
  readonly live: boolean;
  /**
   * The conversation's item it was started at: where its card stands with no chapter for its
   * task; `null` where its crew named none (an older Mate's), and it stands at the end.
   */
  readonly itemId: string | null;
  /**
   * When the newest piece it worked went into the Mate's code, by the Mate's clock (its pieces
   * landed since it started); `null` before one did. Its card follows it down the conversation.
   */
  readonly landedAt: string | null;
  /**
   * HQ's digest says the crew works and its feed has not answered yet: the row holds its card's
   * room, and the card takes it once the feed answers.
   */
  readonly coming?: true;
}

/**
 * The crews' runs that stand as cards of their own in a conversation: each run that reports to it
 * (`from`) that no crew-run card started, as Give it a task starts one in the Mate's main
 * conversation. A run a card started stands in that card. The Mate's own turns, on the same task
 * or not, never stand for it: the crew's run is not the Mate's turn.
 */
export function crewRunsIn(
  crews: ReadonlyArray<{
    readonly crewId: string;
    readonly snapshot: Pick<CrewSnapshot, "run" | "crew" | "board"> | null;
  }>,
  conversationId: string,
): ReadonlyArray<CrewRunHere> {
  return crews.flatMap(({ crewId, snapshot }): ReadonlyArray<CrewRunHere> => {
    if (snapshot == null) return [];
    const run = snapshot.run;
    if (run == null || run.ask !== undefined || run.from?.conversationId !== conversationId)
      return [];
    const started = Date.parse(run.startedAt);
    return [
      {
        runId: run.id,
        crewId,
        taskId: run.from.task ?? null,
        take: run.from.take ?? null,
        title: snapshot.crew?.briefTitle ?? "",
        startedAt: run.startedAt,
        live: crewRunRead(snapshot).active !== null,
        itemId: run.from.itemId ?? null,
        landedAt: snapshot.board.tasks.reduce<string | null>(
          (newest, { state, landedAt }) =>
            state === "landed" &&
            landedAt !== null &&
            Date.parse(landedAt) >= started &&
            (newest === null || Date.parse(landedAt) > Date.parse(newest))
              ? landedAt
              : newest,
          null,
        ),
      },
    ];
  });
}

/**
 * Whether a crew named by its id is gone from the Mate, as the frame of the crew the Mate shows
 * says (`shown`, with the Mate's list of its crews): `null` while it is unread, so a surface never
 * says it stands and then that it went. A Mate of one crew lists none, and has lost none while
 * that crew stands; one with no crew standing has lost every crew it had.
 */
export function crewGone(
  shown: Pick<CrewSnapshot, "crews" | "crew"> | null,
  crewId: string,
): boolean | null {
  if (shown === null) return null;
  return shown.crews.length > 0 ? !shown.crews.includes(crewId) : shown.crew === null;
}

/**
 * The work that goes with a crewmate taken off its crew: its pieces not finished yet, which the
 * Mate drops as it removes the crewmate (`takeOffCrew`, by the same finished states), in the
 * board's order. Its removal names them before the press.
 */
export function crewWorkDroppedWith(
  tasks: ReadonlyArray<Pick<CrewTask, "owner" | "state" | "standing" | "title">>,
  handle: string,
): ReadonlyArray<string> {
  return tasks
    .filter((task) => task.owner === handle && !crewPieceRead(task).finished)
    .map((task) => task.title);
}

/** A crewmate's copy as it stands on screen, for the press that lets it go. */
export const crewCopyShown = (crewmate: {
  readonly handle: string;
  readonly currentThreadId: string | null;
  readonly lane: { readonly startedAt?: string | undefined } | null;
}): CrewCopyShown => ({
  handle: crewmate.handle,
  conversationId: crewmate.currentThreadId,
  ...(crewmate.lane?.startedAt === undefined ? {} : { startedAt: crewmate.lane.startedAt }),
});

/**
 * The copies a removal's press lets go of once its person agreed to the Mate's own list: those the
 * question named before, each refused one now with the files the Mate named. Work not landed goes
 * only where a question named it.
 */
export function crewCopiesLetGo(
  named: ReadonlyArray<CrewCopyShown>,
  refused: ReadonlyArray<CrewCopyHolds>,
  crewmates: ReadonlyArray<Parameters<typeof crewCopyShown>[0]>,
): ReadonlyArray<CrewCopyShown> {
  const asked = refused.flatMap(({ handle, files, unlanded }): ReadonlyArray<CrewCopyShown> => {
    const before = named.find((copy) => copy.handle === handle);
    const crewmate = crewmates.find((row) => row.handle === handle);
    if (before === undefined && crewmate === undefined) return [];
    const { filesOnly, ...copy } = before ?? { ...crewCopyShown(crewmate!), filesOnly: true };
    const onlyFiles = filesOnly === true && unlanded !== true;
    return [{ ...copy, files, ...(onlyFiles ? { filesOnly: true as const } : {}) }];
  });
  return [...named.filter((copy) => !asked.some(({ handle }) => handle === copy.handle)), ...asked];
}

/**
 * Whether a refusal names only what the press already let go: the copy it named stands no more
 * (rebuilt, or its crewmate seated again), and asking the same again would change nothing.
 */
export const crewCopiesNamed = (
  named: ReadonlyArray<CrewCopyShown>,
  refused: ReadonlyArray<CrewCopyHolds>,
): boolean =>
  refused.every(({ handle, files, unlanded }) => {
    const copy = named.find((each) => each.handle === handle);
    if (copy === undefined || (unlanded === true && copy.filesOnly === true)) return false;
    return files === null
      ? copy.files === null
      : files.every((file) => copy.files?.includes(file) === true);
  });

/**
 * Each copy a removal's question named, once: what an unread one holds goes unknown, and commits not
 * landed only where the question named them beside its pieces.
 */
export const crewDropsLetGo = (
  drops: ReadonlyArray<CrewDroppedWork>,
): ReadonlyArray<CrewCopyShown> =>
  [...new Set(drops.map((drop) => drop.copy.handle))].map((handle) => {
    const own = drops.filter((drop) => drop.copy.handle === handle);
    const { copy } = own[0]!;
    const unread = own.some((drop) => drop.unread === true);
    const commits = own.some((drop) => drop.kind === "copy" && drop.unread !== true);
    return {
      ...copy,
      ...(unread ? { files: null } : {}),
      ...(commits ? {} : { filesOnly: true as const }),
    };
  });

/**
 * The work that goes with a removed crew: every crewmate's pieces not finished (`crewWorkDroppedWith`)
 * and beside them, by name, each builder whose copy holds commits not in the Mate's code (a piece not
 * started has none: they are older), or can't be read (its need stands in `attention`), so nobody
 * knows what it holds, in the crew's order. A removal names it and drops it in the same press.
 */
export function crewWorkDroppedWithCrew(
  crewmates: ReadonlyArray<{
    readonly handle: string;
    readonly displayName: string;
    readonly currentThreadId: string | null;
    readonly lane: { readonly ahead: number; readonly startedAt?: string | undefined } | null;
  }>,
  tasks: ReadonlyArray<Pick<CrewTask, "owner" | "state" | "standing" | "title">>,
  attention: ReadonlyArray<Pick<CrewAttention, "kind" | "handle" | "retry">>,
): ReadonlyArray<CrewDroppedWork> {
  const unread = new Set(
    attention
      .filter((row) => row.kind === "interrupted" && row.retry === true)
      .map((row) => row.handle),
  );
  return crewmates.flatMap((crewmate): ReadonlyArray<CrewDroppedWork> => {
    const { handle, displayName: name, lane } = crewmate;
    const copy = crewCopyShown(crewmate);
    const pieces = crewWorkDroppedWith(tasks, handle).map((title): CrewDroppedWork => ({
      kind: "piece",
      name: title,
      copy,
    }));
    const commits: ReadonlyArray<CrewDroppedWork> =
      (lane?.ahead ?? 0) > 0 ? [{ kind: "copy", name, copy }] : [];
    // What a copy nobody can read holds is no part of its work: it is named beside it.
    const unknown: ReadonlyArray<CrewDroppedWork> = unread.has(handle)
      ? [{ kind: "copy", name, copy, unread: true }]
      : [];
    return [...pieces, ...commits, ...unknown];
  });
}

/** A piece not finished, by its title, or a builder's copy of commits not landed or not to be read, by its name. */
export interface CrewDroppedWork {
  readonly kind: "piece" | "copy";
  readonly name: string;
  /** The copy it goes with, which the removal's press names. */
  readonly copy: CrewCopyShown;
  /** The copy can't be read, so nobody knows what it holds. */
  readonly unread?: true;
}
