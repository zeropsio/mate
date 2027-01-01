/**
 * A crew's line: whether it runs, who works, how far it is and since when, the one model every
 * place that says it draws. It reads the pulse its Mate worked out (`CrewPulse`) from the Mate's
 * own frame or from HQ's digest of the Mate; it never works out by itself whether a crew runs.
 *
 * Pure: a Mate older than the pulse sends none, and its crews have no line.
 */
import type { Crewmate, CrewProgress, CrewPulse, CrewSnapshot, CrewTask } from "@t3tools/contracts";
import {
  MATE_SHAPE_OF_TINT,
  MATE_TINT_IDS,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import type { CrewDigest } from "@t3tools/shared/mateLink";

import { crewPieceTime, type CrewPieceTime } from "./crewPieceTime.ts";
import { handedPieceMoment } from "./builderWork.ts";
import type { CrewClusterFace } from "./crewLineUp.ts";
import { crewPieceRead, crewRunWorkOf, crewWaitsFor } from "./crewPieceStands.ts";
import { crewRunRead, crewFacesOf, crewPiecesCounted, digestNeeds } from "./crewRunStanding.ts";
import {
  CREW_PROCESS_WORDS,
  CREW_PULSE_WORDS,
  crewLineAsksWord,
  crewLineNeedsWord,
  crewLineReadyWord,
  crewTaskName,
} from "./phrases.ts";

/** A crewmate as its crew's line may draw or name it. */
interface LineCrewmate {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly lead: boolean;
}

/**
 * What a crew's line stands at: something of it waits on its reader; it moves; it rests, and says
 * for what; or nothing can move it, which its lead has been told (`CrewPulse`).
 */
export type CrewPulseState = "asks" | "works" | "waits" | "still";

export interface CrewPulseLine {
  readonly crewId: string;
  readonly name: string;
  readonly state: CrewPulseState;
  /** Up next behind the Mate's crew at work: it has not begun. */
  readonly upNext: boolean;
  /** Who asks, else who works, else its lead at rest: three at most, the rest counted (`more`). */
  readonly faces: ReadonlyArray<CrewClusterFace>;
  readonly more: number;
  readonly words: string;
  /** Since when it has been so; its clock counts only while it moves (`works`). */
  readonly since: string;
  readonly progress: CrewProgress | null;
}

const FACES = 3;

const tintOf = (tint: string | null): MateTintId =>
  MATE_TINT_IDS.find((id) => id === tint) ?? MATE_TINT_IDS[0];

const lineCrewmate = (mate: {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: string | null;
  readonly lead: boolean;
}): LineCrewmate => {
  const tint = tintOf(mate.tint);
  return {
    handle: mate.handle,
    name: mate.displayName,
    tint,
    shape: MATE_SHAPE_OF_TINT[tint],
    lead: mate.lead,
  };
};

function pulseWords(
  pulse: CrewPulse,
  names: ReadonlyArray<string>,
  mateName: string,
  owner: string | null,
): string {
  if (pulse.kind === "works") {
    if (names.length > 0) return CREW_PULSE_WORDS.works(names);
    switch (pulse.step) {
      case "starting":
        return CREW_PULSE_WORDS.starting;
      case "checking":
        return CREW_PULSE_WORDS.checking;
      case "landing":
        return CREW_PULSE_WORDS.landing(mateName);
      default:
        return CREW_PULSE_WORDS.works([]);
    }
  }
  if (pulse.kind === "still") return CREW_PULSE_WORDS.still;
  switch (pulse.on) {
    case "update":
      return CREW_PULSE_WORDS.update(mateName);
    case "mate":
      return CREW_PULSE_WORDS.mate(mateName);
    case "limit":
      return CREW_PULSE_WORDS.limit;
    case "paused":
      return CREW_PULSE_WORDS.paused;
    case "crew":
      return CREW_PULSE_WORDS.upNext(pulse.behind);
    case "you":
      return CREW_PULSE_WORDS.person(owner);
    default:
      return CREW_PULSE_WORDS.waits;
  }
}

/** One crew's line; `null` for a pulse of a kind this build does not know. */
export function crewPulseLine(input: {
  readonly crewId: string;
  readonly name: string;
  readonly pulse: CrewPulse;
  readonly progress: CrewProgress | null;
  /** Its crewmates, and any other of the Mate's its pulse or its ask may name. */
  readonly crewmates: ReadonlyArray<LineCrewmate>;
  /**
   * What of it waits on this reader first, said as what waits ("Pax asks you something"), never as
   * the act, which is its press's; `null` for nothing.
   */
  readonly asks: { readonly handle: string | null; readonly words: string } | null;
  readonly mateName: string;
  /** Whose crew it is, where that is not the reader; `null` for the reader's own. */
  readonly owner: string | null;
}): CrewPulseLine | null {
  const { pulse, asks, crewmates } = input;
  if (pulse.kind === "unknown") return null;
  const working = pulse.who.flatMap(
    (handle) => crewmates.find((mate) => mate.handle === handle) ?? [],
  );
  const asking = crewmates.find((mate) => mate.handle === asks?.handle);
  const lead = crewmates.find((mate) => mate.lead);
  const state: CrewPulseState = asks !== null ? "asks" : pulse.kind;
  const stands =
    asking !== undefined && state === "asks"
      ? [asking]
      : working.length > 0
        ? working
        : lead === undefined
          ? []
          : [lead];
  return {
    crewId: input.crewId,
    name: input.name,
    state,
    upNext: pulse.on === "crew",
    faces: stands.slice(0, FACES).map((mate) => ({
      key: mate.handle,
      tint: mate.tint,
      shape: mate.shape,
      state:
        state === "asks" && mate === asking
          ? ("needs" as const)
          : pulse.who.includes(mate.handle)
            ? ("working" as const)
            : ("idle" as const),
    })),
    more: Math.max(0, stands.length - FACES),
    words:
      asks?.words ??
      pulseWords(
        pulse,
        working.map((mate) => mate.name),
        input.mateName,
        input.owner,
      ),
    since: pulse.since,
    progress:
      input.progress === null
        ? null
        : crewPiecesCounted(input.progress.done, input.progress.total, input.progress.review),
  };
}

/** What a Mate's one line says first: what needs its reader, what moves, then what stands. */
const FIRST: Readonly<Record<CrewPulseState, number>> = { asks: 0, works: 1, still: 2, waits: 3 };

/**
 * The one line of a Mate with several crews: the crew that needs its reader, else the one at work,
 * else one that stands, and one up next only where nothing else of the Mate's crews is on.
 */
export function mateCrewPulse(lines: ReadonlyArray<CrewPulseLine>): CrewPulseLine | null {
  const rank = (line: CrewPulseLine) =>
    FIRST[line.state] + (line.upNext && line.state !== "asks" ? 4 : 0);
  return lines.reduce<CrewPulseLine | null>(
    (first, line) => (first === null || rank(line) < rank(first) ? line : first),
    null,
  );
}

/** A finished piece's notification stays silent only while its own crew works. */
export function digestCrewWorks(digest: CrewDigest, of?: string): boolean {
  const crews = digest.crews ?? [];
  const crew =
    of === undefined
      ? undefined
      : digestNeeds(digest).find((need) => need.kind === "ready-to-land" && need.id === of)?.crew;
  return crews.some(
    ({ crew: id, pulse }) => pulse.kind === "works" && (of === undefined || id === crew),
  );
}

/** A Mate's crews from HQ's digest of it, open or not: a line each, the crew at work first. */
export function digestCrewPulses(input: {
  readonly digest: CrewDigest;
  readonly mateName: string;
  /** Whose Mate it is, where that is not the reader; `null` for the reader's own. */
  readonly owner: string | null;
}): ReadonlyArray<CrewPulseLine> {
  const { digest, mateName, owner } = input;
  const crews = digest.crews ?? [];
  const crewmates = [...digest.crewmates, ...(digest.others ?? [])].map(lineCrewmate);
  const nameOf = (handle: string | null) =>
    crewmates.find((mate) => mate.handle === handle)?.name ?? "The crew";
  const needs = owner === null ? digestNeeds(digest) : [];
  return crews.flatMap(({ crew, name, pulse, progress }) => {
    // What it names first, as its run's card does.
    const need = needs.find((each) => each.crew === crew);
    const who = nameOf(need?.handle ?? null);
    const asks =
      need === undefined
        ? null
        : {
            handle: need.handle,
            words:
              need.kind === "question"
                ? crewLineAsksWord(who)
                : need.kind === "ready-to-land"
                  ? crewLineReadyWord([who])
                  : crewLineNeedsWord([who]),
          };
    const line = crewPulseLine({
      crewId: crew,
      name,
      pulse,
      progress: progress ?? null,
      crewmates,
      asks,
      mateName,
      owner,
    });
    return line === null ? [] : [line];
  });
}

/** A crew's line from its Mate's own frame; `null` while it has no pulse. */
export function snapshotCrewPulse(input: {
  readonly snapshot: Pick<CrewSnapshot, "crewId" | "crew" | "crewmates" | "pulse" | "progress">;
  /** What of it waits on this reader first, as its run's card says it; `null` for nothing. */
  readonly asks: { readonly handle: string | null; readonly words: string } | null;
  readonly mateName: string;
  readonly owner: string | null;
}): CrewPulseLine | null {
  const { snapshot, asks, mateName, owner } = input;
  if (snapshot.pulse === undefined || snapshot.crew === null) return null;
  return crewPulseLine({
    crewId: snapshot.crewId,
    name: snapshot.crew.name,
    pulse: snapshot.pulse,
    progress: snapshot.progress ?? null,
    crewmates: snapshot.crewmates.map((mate) =>
      lineCrewmate({ ...mate, lead: mate.kind === "lead" }),
    ),
    asks,
    mateName,
    owner,
  });
}

/**
 * Who of a crew has a turn running now, as its pulse says; `null` where its Mate sends no pulse.
 * `crewAtWorkNow` answers then too.
 */
function crewPulseWho(snapshot: Pick<CrewSnapshot, "pulse">): ReadonlySet<string> | null {
  const pulse = snapshot.pulse;
  return pulse === undefined || pulse.kind === "unknown" ? null : new Set(pulse.who);
}

/** A builder is at a piece of its own now: it builds it, or its check runs. */
const OWN_WORK: ReadonlySet<CrewTask["state"]> = new Set(["working", "checking"]);

/** The pieces builders are at that a person asked them for themselves, no run of their crew on. */
const ownWork = (snapshot: Pick<CrewSnapshot, "board">) =>
  snapshot.board.tasks.filter(
    (task) => task.direct === true && OWN_WORK.has(crewPieceRead(task).stage),
  );

/** A crew as its feed is read (`useCrew`): its frame, its conversations, and whether it is current. */
export interface CrewWorkRead {
  readonly snapshot: Pick<CrewSnapshot, "pulse" | "turns"> | null;
  readonly view: {
    readonly crewmates: ReadonlyArray<{
      readonly crewmate: Pick<Crewmate, "handle">;
      readonly working: boolean;
    }>;
  } | null;
  /** The frame is current; a lost link or a Mate that sleeps keeps its last one. */
  readonly current: boolean;
  /** Who works as HQ says now, for a frame that is not current (`crewRelayedWho`). */
  readonly relayed?: ReadonlyArray<string> | null | undefined;
}

/**
 * Who of a crew has a turn running as HQ holds it of its Mate, the menu's own source: what a crew's
 * frame that is not current is read by, so a page whose link to the Mate is lost says of it what the
 * menu beside it says. `null` where HQ says nothing of now either: the Mate asleep, or the crew with
 * no pulse.
 */
export function crewRelayedWho(
  told: {
    readonly crew: Pick<CrewDigest, "crews"> | null;
    /** The Mate's overview at HQ is live. */
    readonly current: boolean;
  },
  crewId: string,
): ReadonlyArray<string> | null {
  const pulse = told.current
    ? told.crew?.crews?.find(({ crew }) => crew === crewId)?.pulse
    : undefined;
  return pulse === undefined || pulse.kind === "unknown" ? null : pulse.who;
}

const NOBODY: ReadonlySet<string> = new Set();

/**
 * Who of a crew works now, the one answer every face, row and ring of it reads: whoever has a turn
 * running, as its pulse says while a run of it is on and its `turns` while none is, a person
 * asking one of its builders themselves; an older Mate's crew by its own conversations, never by a
 * piece's state, which stays as it was once its turn is stopped. While the frame is not current, what the
 * last one said may be over: whoever HQ says works (`relayed`), else nobody.
 */
export function crewAtWorkNow({
  snapshot,
  view,
  current,
  relayed,
}: CrewWorkRead): ReadonlySet<string> {
  if (snapshot === null) return NOBODY;
  if (!current) return relayed == null ? NOBODY : new Set(relayed);
  return (
    crewPulseWho(snapshot) ??
    (snapshot.turns === undefined ? null : new Set(snapshot.turns)) ??
    new Set(view?.crewmates.flatMap((row) => (row.working ? [row.crewmate.handle] : [])))
  );
}

/**
 * Who of a crew works, for a card whose words stand while the frame is not current: as HQ says now,
 * else as the last frame said. The run's card and a builder's piece both read it.
 */
export const crewAtWorkLastSaid = (read: CrewWorkRead): ReadonlySet<string> =>
  crewAtWorkNow({ ...read, current: read.current || read.relayed == null });

/**
 * Whose face in the crew works now: `crewAtWorkNow`, but for a crewmate at no piece while its next
 * waits its turn, whose row says Up next. The run's roster draws the same rule (`crewFacesOf`).
 */
export function crewFacesAtWork(
  read: CrewWorkRead & {
    readonly snapshot: Parameters<typeof crewFacesOf>[0] | null;
  },
): ReadonlySet<string> {
  return read.snapshot === null ? NOBODY : crewFacesOf(read.snapshot, crewAtWorkNow(read));
}

/** Whether a crew's run stands paused, by a person or at a plan's limit: nobody goes on by itself. */
export function crewPulsePaused(pulse: CrewPulse | undefined): boolean {
  return pulse?.kind === "waits" && (pulse.on === "paused" || pulse.on === "limit");
}

/** A piece of a crew's run under way, as the crews card lists it under its crew. */
export interface CrewPulsePiece {
  readonly taskId: string;
  /** Its title as its card names it; a review's says so ("Review: Heart button"). */
  readonly title: string;
  /** The crewmate on it, by handle. */
  readonly handle: string;
  /** Its crewmate has a turn running now (`pulse.who`): only then does it move. */
  readonly moves: boolean;
  /** Why it does not move, in the words its builder's card says it in; `null` while it moves. */
  readonly why: string | null;
  /** How long it has taken so far (`crewPieceTime`). */
  readonly time: CrewPieceTime | null;
}

/** A piece someone is on: given out and not yet built. */
const UNDER_WAY: ReadonlySet<CrewTask["state"]> = new Set(["working", "rework", "blocked"]);
const CHECKING: ReadonlySet<CrewTask["state"]> = new Set(["merging", "checking"]);

/**
 * A crew's pieces under way in its plan's order, a review among them, each moving only while its
 * crewmate is in its pulse's `who`; one that does not says why as its builder's card does
 * (`handedPieceProcess`), but for a frame that is not current, which says nothing of now. Built and
 * finished pieces are no rows. With no pulse, the pieces its builders are at that a person asked
 * them for themselves; `null` for none.
 */
export function crewPulsePieces(input: {
  readonly snapshot: Pick<
    CrewSnapshot,
    "pulse" | "turns" | "board" | "run" | "crewmates" | "attention" | "work" | "progress"
  >;
  readonly view: CrewWorkRead["view"];
  readonly current: boolean;
  readonly relayed?: CrewWorkRead["relayed"];
  readonly mateName: string;
}): ReadonlyArray<CrewPulsePiece> | null {
  const { snapshot, current, mateName } = input;
  const who = crewAtWorkNow(input);
  if (crewPulseWho(snapshot) === null) {
    const own = ownWork(snapshot).map((task) => {
      const runs = who.has(task.owner);
      const checking = crewPieceRead(task).stage === "checking";
      return {
        taskId: task.id,
        title: crewTaskName(task.title),
        handle: task.owner,
        moves: runs,
        why: runs || !current || checking ? null : CREW_PROCESS_WORDS.pieceNextTurn,
        time: crewPieceTime(task, runs || checking),
      };
    });
    return own.length === 0 ? null : own;
  }
  const { busy } = crewRunRead(snapshot);
  const { tasks } = crewRunWorkOf(snapshot, snapshot.run);
  const titleOf = (task: CrewTask) => {
    const reviewed =
      task.reviews === undefined ? undefined : tasks.find((each) => each.id === task.reviews);
    const name = crewTaskName(reviewed?.title ?? task.title);
    return reviewed === undefined ? name : CREW_PULSE_WORDS.review(name);
  };
  return tasks
    .filter((task) => {
      const { stage } = crewPieceRead(task);
      return UNDER_WAY.has(stage) || CHECKING.has(stage);
    })
    .map((task): CrewPulsePiece => {
      const moves = who.has(task.owner);
      const crewmate = snapshot.crewmates.find((mate) => mate.handle === task.owner);
      const moment =
        moves || !current || CHECKING.has(crewPieceRead(task).stage)
          ? null
          : handedPieceMoment(task, {
              stopped: false,
              heldForUpdate: crewmate?.heldForUpdate === true,
              working: false,
            });
      // Its builder is in no turn: whoever builds the piece it named, else its lead, has the word.
      const waitsOn =
        moment === "next-turn" ? crewWaitsFor(task, tasks, snapshot.crewmates) : undefined;
      return {
        taskId: task.id,
        title: titleOf(task),
        handle: task.owner,
        moves,
        why:
          moment === "waits"
            ? CREW_PROCESS_WORDS.pieceWaits(
                task.waitsFor === "mate"
                  ? mateName
                  : task.standing === "asks-lead"
                    ? (snapshot.crewmates.find((mate) => mate.kind === "lead")?.displayName ?? null)
                    : null,
              )
            : moment === "held"
              ? CREW_PROCESS_WORDS.pieceHeld(mateName)
              : moment === null
                ? null
                : waitsOn === undefined
                  ? CREW_PROCESS_WORDS.pieceNextTurn
                  : CREW_PROCESS_WORDS.pieceWaits(waitsOn.displayName),
        time: crewPieceTime(task, busy, {
          attention: snapshot.attention,
          works: moves,
          waits: waitsOn !== undefined,
        }),
      };
    });
}
