/**
 * A crew's card on the Crew tab, as the card draws its facts: the one line under its name, and what
 * each face's corner says.
 *
 * The line is one line in every state, so the card keeps its height: free, *Give it a task* (off
 * while nobody leads); at work, its task and its meter, or in the meter's place what its run waits
 * on the reader for (its run's own verdict, `crewWaitLine`, which its host reads); its task waiting while another of the Mate's crews works,
 * that task, Up next; its builders' copies being made, Setting up; a copy that could not be made,
 * *Ask <Mate> to fix it*. Not at work, a crew that waits on the reader ends that line in one press
 * for what waits (`CrewTabNeed`). Being edited it holds *Remove crew* (off while
 * the crew has a task) and Done; *Remove crew* asks on that same line; a new crew holds *Create
 * crew*, off until a lead and a builder sit and where they can work is read.
 *
 * Pure: every fact arrives from the crew's snapshot, its home and the page's own state.
 */
import {
  crewNeedKind,
  type CrewAttention,
  type CrewMemberKind,
  type Crewmate,
  type CrewSnapshot,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";

import {
  crewSeatOpens,
  type CrewFaceState,
  type CrewLineUpSeat,
  type CrewSeatOpen,
} from "./crewLineUp.ts";
import { crewPieceRead } from "./crewPieceStands.ts";
import { crewNeedOwner, crewNeedsByHandle, crewRunRead } from "./crewRunStanding.ts";
import { crewHeldPhrase, crewLimitAgent, crewNeedAct, crewNeedSentence } from "./phrases.ts";

/**
 * Which crew a card is: `made` (the Mate applied it), `written` (its home is on the Mate and seats
 * someone, never made: a proposal's Edit wrote it, or an older tab did), the page's own new crew
 * (`held`, nothing of it written), or `none` (nothing to draw: no crew yet).
 */
export type CrewCardKind = "made" | "written" | "held" | "none";

export function crewCardKind(crew: {
  /** The Mate applied it. */
  readonly made: boolean;
  /** The page holds it as a new crew of its own. */
  readonly held: boolean;
  /** Its home on the Mate seats someone. */
  readonly seated: boolean;
}): CrewCardKind {
  if (crew.made) return "made";
  if (crew.held) return "held";
  return crew.seated ? "written" : "none";
}

/**
 * The page's own new crew after the Mate's crews are read: spent once the Mate made it, so it is
 * that crew's card from then on, and nothing of it comes back as a new crew when that crew goes.
 */
export function crewHeldAfter<Held extends { readonly id: string }>(
  held: Held | null,
  made: ReadonlySet<string>,
): Held | null {
  return held !== null && made.has(held.id) ? null : held;
}

/** What the page is doing with the card: showing it, editing it, asking to remove it, or a new crew. */
export type CrewCardMode = "shown" | "editing" | "removing" | "new";

/** Where the crew's builders' copies of the code stand. */
export type CrewCopies =
  | { readonly kind: "stand" }
  | { readonly kind: "making" }
  /** The first builder whose copy could not be made, or is gone since. */
  | {
      readonly kind: "failed";
      readonly handle: string;
      /** Whose copy, and why, as the card's line says it. */
      readonly said: string;
    };

/** The seats a new crew still lacks before it can be created. */
export type CrewMissingSeat = Extract<CrewMemberKind, "lead" | "writer">;

/**
 * What of a crew not at work waits on the reader, as the press at its line's end says it: the
 * first need in the words the menu's Needs you says it in, how many more wait, and where it is
 * answered.
 */
export interface CrewTabNeed {
  readonly words: string;
  /** Drawn as a quiet "+N"; 0 draws nothing. */
  readonly more: number;
  /** The conversation, in this crew, of the crewmate the need stands on, or its page. */
  readonly opens: CrewSeatOpen;
}

/** The card's line under its name. */
export type CrewTabLine =
  /** Free: *Give it a task*; `off` says why it cannot be pressed (nobody leads). */
  | { readonly kind: "give"; readonly off: "no-lead" | null; readonly need: CrewTabNeed | null }
  /**
   * At work: its task, then its meter, or in the meter's place what its run waits on the reader
   * for (`crewWaitLine`): its press is the task's own, the task's card brought into view where
   * that is answered.
   */
  | { readonly kind: "work" }
  /** Its task waits while another of the Mate's crews works (`null`: untitled). */
  | { readonly kind: "up-next"; readonly task: string | null; readonly need: CrewTabNeed | null }
  /** Its builders' copies are being made. */
  | { readonly kind: "setup"; readonly need: CrewTabNeed | null }
  /** A builder's copy could not be made: `said` is whose and why, and the Mate is asked to fix it. */
  | {
      readonly kind: "setup-failed";
      readonly handle: string;
      readonly said: string;
      readonly need: CrewTabNeed | null;
    }
  /** Being edited: Done. */
  | { readonly kind: "edit" }
  /** Remove crew asks; `leaving`: the crewmates who go from the Mate with it, by name. */
  | {
      readonly kind: "remove";
      readonly leaving: ReadonlyArray<string>;
      /** The work not landed that goes with it (`crewWorkDroppedWithCrew`). */
      readonly drops: ReadonlyArray<{
        readonly kind: "piece" | "copy";
        readonly name: string;
        readonly unread?: true;
      }>;
    }
  /**
   * A new crew: *Create crew*, off while a seat it needs is empty (`missing`), and held where it
   * stands while where its builders can work is still read (`placesUnread`).
   */
  | {
      readonly kind: "create";
      readonly missing: ReadonlyArray<CrewMissingSeat>;
      readonly placesUnread: boolean;
    };

export interface CrewTabLineInput {
  readonly mode: CrewCardMode;
  /** Who sits, by seat. */
  readonly seats: ReadonlyArray<{ readonly kind: CrewMemberKind }>;
  /** A run is on, working a task. */
  readonly atWork: boolean;
  /** The task given while another crew worked, `undefined` when none waits (`null`: untitled). */
  readonly upNext?: string | null | undefined;
  /** That task is no Board task's: it goes with the crew where that is removed. */
  readonly upNextGoes?: boolean | undefined;
  readonly copies: CrewCopies;
  /** The crew's id: a crewmate's page opens in it. */
  readonly crewId: string;
  /** What of the crew waits on the reader, in its feed's order (its snapshot's attention). */
  readonly needs: ReadonlyArray<Pick<CrewAttention, "kind" | "handle" | "agentRefused" | "limit">>;
  /** The standing crew: whose a need is, its name, its conversation in this crew. */
  readonly crewmates: ReadonlyArray<
    Pick<Crewmate, "handle" | "kind" | "displayName" | "currentThreadId" | "login">
  >;
  /** Who would go from the Mate with the crew (`crewmatesOnlyHere`), by name; asked when removing. */
  readonly leaving?: ReadonlyArray<string> | undefined;
  /** Remove crew: the work not landed that goes with it. */
  readonly drops?: Extract<CrewTabLine, { kind: "remove" }>["drops"] | undefined;
  /**
   * Where a new crew's builders can work (the project's dev pools) is still being read: its
   * builders are never placed, nor the crew written, from places not read yet.
   */
  readonly placesUnread?: boolean | undefined;
}

/**
 * The first thing a crew waits on the reader for, in the menu's Needs you words, on whom it stands
 * (`crewNeedOwner`): "Review Theo's work", "Answer Ines"; `null` while nothing waits.
 */
export function crewNeedOf(
  needs: ReadonlyArray<Pick<CrewAttention, "kind" | "handle" | "agentRefused" | "limit">>,
  crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "kind" | "displayName" | "login">>,
): string | null {
  return crewNeedActOf(needs, crewmates)?.phrase ?? null;
}

/**
 * That first thing as its act (`crewNeedAct`): its phrase, and the word of the press that opens
 * where it is answered; `null` while nothing waits.
 */
export function crewNeedActOf(
  needs: ReadonlyArray<Pick<CrewAttention, "kind" | "handle" | "agentRefused" | "limit">>,
  crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "kind" | "displayName" | "login">>,
): ReturnType<typeof crewNeedAct> | null {
  const [first] = needs;
  if (first === undefined) return null;
  const owner = crewNeedOwner(first, crewmates);
  const crewmate = crewmates.find((row) => row.handle === owner);
  if (crewmate === undefined) return null;
  const act = crewNeedAct(crewmate.displayName, { kind: "row", row: crewNeedKind(first) });
  if (first.kind !== "usage-limit" || first.limit === undefined) return act;
  // The row names whose plan and everyone it holds.
  const held = first.limit.handles?.flatMap(
    (handle) => crewmates.find((row) => row.handle === handle)?.displayName ?? [],
  );
  const agent = crewLimitAgent(first.limit, crewmate.login);
  return { ...act, phrase: crewHeldPhrase(held ?? [crewmate.displayName], agent) };
}

/** The press for what waits: the first need (`crewNeedOf`), where it is answered, and the rest. */
function crewTabNeed(
  card: Pick<CrewTabLineInput, "crewId" | "needs" | "crewmates">,
): CrewTabNeed | null {
  const [first] = card.needs;
  const words = crewNeedOf(card.needs, card.crewmates);
  if (first === undefined || words === null) return null;
  const owner = crewNeedOwner(first, card.crewmates);
  const crewmate = card.crewmates.find((row) => row.handle === owner);
  if (crewmate === undefined) return null;
  return {
    words,
    more: card.needs.length - 1,
    opens:
      crewNeedKind(first) === "agent-refused" || first.kind === "delivery-failed"
        ? { kind: "page", handle: crewmate.handle, crewId: card.crewId }
        : crewSeatOpens(
            {
              id: card.crewId,
              seats: card.crewmates.map((row) => ({
                handle: row.handle,
                chat: row.currentThreadId,
              })),
            },
            crewmate.handle,
          ),
  };
}

/**
 * What of its crew waits on the reader at one crewmate, as its page says it: the needs that stand
 * on it (`crewNeedsByHandle`, as its face's corner reads them) in the line's own words; `null` when
 * none does.
 */
export function crewmateNeed(
  card: Pick<CrewTabLineInput, "crewId" | "needs" | "crewmates">,
  handle: string,
): CrewTabNeed | null {
  return crewTabNeed({
    ...card,
    needs: crewNeedsByHandle(card.needs, card.crewmates).get(handle) ?? [],
  });
}

/** What one crewmate waits on the reader for, as a surface that lists each of them says it. */
export interface CrewmateAsk {
  readonly need: CrewAttention;
  /** Whom it is about: whom it stands on, or everyone a used-up plan holds. */
  readonly who: ReadonlyArray<string>;
  /** What they ask, in the need's own sentence; its phrase where the need says nothing itself. */
  readonly words: string;
  /** The word of the press that opens where it is answered. */
  readonly act: string;
  readonly opens: CrewSeatOpen;
}

/**
 * Everyone of a crew something waits on the reader for, in the feed's order: the first need that
 * stands on each (`crewNeedsByHandle`, as its face's corner reads them).
 */
export function crewmateAsks(
  crew: Pick<CrewSnapshot, "crewId" | "attention" | "crewmates" | "board" | "hosts">,
  mateName: string,
  clock: Parameters<typeof crewNeedSentence>[3],
): ReadonlyArray<CrewmateAsk> {
  const { crewId, attention, crewmates } = crew;
  return [...crewNeedsByHandle(attention, crewmates)].flatMap(([handle, needs]) => {
    const [need] = needs;
    const act = crewNeedActOf(needs, crewmates);
    const at = crewTabNeed({ crewId, needs, crewmates });
    if (handle === null || need === undefined || act === null || at === null) return [];
    return [
      {
        need,
        who: need.limit?.handles ?? [handle],
        words: crewNeedSentence(need, crew, mateName, clock) || act.phrase,
        act: act.word,
        opens: at.opens,
      },
    ];
  });
}

/**
 * The reason a crewmate's agent refused its piece, in the agent's words, while it still runs on the
 * login and model that refused (`crewNeedKind`'s `agent-refused`); `null` for any other need.
 */
export const crewAgentRefusal = (
  need: Pick<CrewAttention, "kind" | "agentRefused" | "text">,
): string | null => (crewNeedKind(need) === "agent-refused" ? need.text : null);

/**
 * The pieces its lead planned that wait for a run: the lead's plan starts in one alone, and with no
 * run on or on its way the person's Start or their next task begins it. A plan its lead asks about first
 * (`proposed`) waits for the person's Accept before that. Empty while a run is on.
 */
export function crewPlannedPieces(
  crew: Pick<CrewSnapshot, "run" | "starting" | "board">,
): ReadonlyArray<CrewSnapshot["board"]["tasks"][number]> {
  if (crewRunRead(crew).open) return [];
  return crew.board.tasks.filter((task) => {
    const { stage } = crewPieceRead(task);
    return task.source === "lead" && (stage === "queued" || stage === "proposed");
  });
}

/**
 * The pieces a run its person stopped left begun with their builders: nobody works on them, and
 * nothing goes on with them but the person's word or the crew's next run. One that waits on the
 * person says so itself (`attention`). Empty while a run is on or on its way.
 */
export function crewLeftPieces(
  crew: Pick<CrewSnapshot, "run" | "starting" | "board" | "attention">,
): ReadonlyArray<CrewSnapshot["board"]["tasks"][number]> {
  if (!crewRunRead(crew).stopped || crew.starting !== undefined) return [];
  const asks = new Set(crew.attention.map((row) => row.taskId));
  return crew.board.tasks.filter((task) => task.standing === "started" && !asks.has(task.id));
}

/**
 * Whether a crew may be removed: never at work, its task left half done, nor while a Board task
 * waits in it, which HQ would hold for a crew that is gone. Any other task that waits goes with it.
 */
export const crewRemovable = (
  card: Pick<CrewTabLineInput, "atWork" | "upNext" | "upNextGoes">,
): boolean => !card.atWork && (card.upNext === undefined || card.upNextGoes === true);

export function crewTabLine(card: CrewTabLineInput): CrewTabLine {
  const sits = (kind: CrewMemberKind) => card.seats.some((seat) => seat.kind === kind);
  if (card.mode === "new") {
    const needed: ReadonlyArray<CrewMissingSeat> = ["lead", "writer"];
    return {
      kind: "create",
      missing: needed.filter((kind) => !sits(kind)),
      placesUnread: card.placesUnread === true,
    };
  }
  // Asked to be removed while it may not be, the card stands as it does.
  if (card.mode === "removing" && crewRemovable(card))
    return { kind: "remove", leaving: card.leaving ?? [], drops: card.drops ?? [] };
  if (card.mode === "editing") return { kind: "edit" };
  // At work, what waits is its run's to say, and answered on the task's card.
  if (card.atWork) return { kind: "work" };
  const need = crewTabNeed(card);
  if (card.upNext !== undefined) return { kind: "up-next", task: card.upNext, need };
  if (card.copies.kind === "failed")
    return { kind: "setup-failed", handle: card.copies.handle, said: card.copies.said, need };
  if (card.copies.kind === "making") return { kind: "setup", need };
  return { kind: "give", off: sits("lead") ? null : "no-lead", need };
}

type CopyRow = Pick<Crewmate, "handle" | "kind" | "lane">;
type NamedCopyRow = CopyRow & Pick<Crewmate, "displayName">;

const making = (row: CopyRow): boolean =>
  row.lane === null || row.lane.state === "creating" || row.lane.state === "setting-up";
const failed = (row: CopyRow): boolean =>
  row.lane?.state === "failed" || row.lane?.state === "missing";

/** Why a builder's copy failed, as its red dot says on hover: the crew's words, or that it is gone. */
const copyFailedReason = (row: CopyRow): string =>
  row.lane?.state === "missing"
    ? "its copy is missing"
    : row.lane?.detail?.trim() || "its copy could not be made";

/** The same as a sentence, beside the press that asks for the fix. */
const copyFailedSaid = (row: NamedCopyRow): string =>
  row.lane?.state === "missing"
    ? `${row.displayName}'s copy is missing`
    : `${row.displayName}'s set-up failed: ${copyFailedReason(row)}`;

/** Where the builders' copies stand: the first failed one, else any still being made, else all stand. */
export function crewCopies(crewmates: ReadonlyArray<NamedCopyRow>): CrewCopies {
  const builders = crewmates.filter((row) => row.kind === "writer");
  const broken = builders.find(failed);
  if (broken !== undefined) {
    return { kind: "failed", handle: broken.handle, said: copyFailedSaid(broken) };
  }
  return builders.some(making) ? { kind: "making" } : { kind: "stand" };
}

/** A crewmate the crew home seats that the standing crew does not have yet. */
export interface CrewCardMember {
  readonly handle: string;
  readonly displayName: string;
  readonly kind: CrewMemberKind;
  readonly tint: MateTintId;
}

/**
 * The card's faces, each in its seat: the standing crew in its order, then whoever its home seats
 * that it lacks. A face's corner is state only: the needs-you dot while something of it waits on
 * the reader (`asks`), else the failed mark where its copy could not be made or is gone, else the
 * spinner while its copy is being made or while its turn runs — never for a piece that only waits
 * in review.
 */
export function crewCardSeats(input: {
  readonly crewmates: ReadonlyArray<
    Pick<Crewmate, "handle" | "displayName" | "tint" | "kind" | "lane">
  >;
  readonly members: ReadonlyArray<CrewCardMember>;
  /** The crewmates whose turn runs now: a piece held in review is no turn. */
  readonly working: ReadonlySet<string>;
  /** The crewmates something waits on the reader for. */
  readonly asks: ReadonlySet<string>;
}): ReadonlyArray<CrewLineUpSeat> {
  const standing = new Set(input.crewmates.map((row) => row.handle));
  const stateOf = (row: (typeof input.crewmates)[number]): CrewFaceState => {
    if (input.asks.has(row.handle)) return "asks";
    const builds = row.kind === "writer";
    if (builds && failed(row)) return "failed";
    const made = builds && making(row);
    return made || input.working.has(row.handle) ? "working" : "idle";
  };
  return [
    ...input.crewmates.map((row): CrewLineUpSeat => ({
      handle: row.handle,
      name: row.displayName,
      tint: row.tint,
      kind: row.kind,
      state: stateOf(row),
      ...(row.kind === "writer" && failed(row) ? { reason: copyFailedReason(row) } : {}),
    })),
    ...input.members
      .filter((member) => !standing.has(member.handle))
      .map((member): CrewLineUpSeat => ({
        handle: member.handle,
        name: member.displayName,
        tint: member.tint,
        kind: member.kind,
        state: "idle",
      })),
  ];
}
