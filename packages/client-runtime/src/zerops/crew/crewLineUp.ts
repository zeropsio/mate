/**
 * A crew's people, as every place that shows them draws them (FINAL rules 1 to 3 and 8): the
 * line-up, its crewmates as faces on one line grouped by seat (Leads, Builds, Reviews), and the
 * lights, the same faces small in the top bar and the menu, whoever works now standing out.
 *
 * Pure: every fact arrives from the crew's seats and the reader.
 */
import type { CrewLandingMode, CrewMemberKind, ThreadId } from "@t3tools/contracts";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";

import { crewReviewer } from "./crewLanding.ts";
import { CREW_WORDS, crewSeatTip, crewSetUpFailed } from "./phrases.ts";

/** What a crewmate is at, as its face says it; `rests` at nothing while its crew is at a task. */
export type CrewFaceState = "idle" | "rests" | "working" | "asks" | "failed" | "leaving";

/**
 * What a face says of its crewmate, state only: the ring while it works, the needs-you dot while something of
 * it waits on the reader, the failed mark where its set-up failed. Never what it runs on.
 */
export type CrewFaceCorner = "working" | "asks" | "failed";

/**
 * Whether a crewmate's face moves by what its crew's roster says it is at: it works, or its copy of
 * the code is on its way. Every place that draws the crew's faces reads this one answer.
 */
export const crewFaceMoves = (state: string | undefined): boolean =>
  state === "working" || state === "coming";

/** One crewmate in its seat, as its crew's snapshot or proposal has it. */
export interface CrewLineUpSeat {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly kind: CrewMemberKind;
  readonly state: CrewFaceState;
  /** A quiet line under its name: what a proposed crewmate runs on (`crewRunsOnNote`). */
  readonly note?: string | undefined;
  /** Why its corner says what it does: a failed copy's cause, which its tip says on hover. */
  readonly reason?: string | undefined;
}

/**
 * Who reviews while no crewmate sits in Reviews: the Mate's own person. The reader in their own
 * Mate; in a Mate the reader only reads along in, its owner.
 */
export interface CrewLineUpReader {
  readonly name: string;
  readonly picture?: string | null | undefined;
  /** The Mate is a colleague's: its owner stands there by name, never as "You". */
  readonly colleague?: boolean | undefined;
  /** Something of the crew's task waits on the reader: their seat wears their mark. */
  readonly waits?: boolean | undefined;
}

/** That person as their seat says them: "You", or the colleague's name. */
export interface CrewLineUpYou extends CrewLineUpReader {
  readonly label: string;
}

export interface CrewLineUpInput {
  /** Who sits, each in its seat; within a seat, in the crew's order. */
  readonly seats: ReadonlyArray<CrewLineUpSeat>;
  /** The Mate's person, where they review (`crewReviewer`); `null` where they do not. */
  readonly you: CrewLineUpReader | null;
  /**
   * Who lets its pieces in, where `you` is the Mate's person whether they review or not: its run's
   * own, `null` without a run. Absent, `you` is decided already.
   */
  readonly landing?: CrewLandingMode | null | undefined;
  /** The crew is being edited: every seat group ends in a ghost seat, every face can be removed. */
  readonly editing: boolean;
  /** 44 where the line-up is the card's body, 36 where a list of its pieces stands under it. */
  readonly size: CrewLineUpSize;
  /** The crewmate whose face stands marked: the one whose conversation is open. */
  readonly marked?: string | null | undefined;
  /** The crewmate whose job is open under the line-up: its name carries "⌄". */
  readonly open?: string | null | undefined;
}

/** 44 and 32 as asked; 36 is 44 with more than six faces, or being edited, more than seven seats. */
export type CrewLineUpSize = 44 | 36 | 32;

export interface CrewLineUpFace {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  /** Its face's mood: `needs` while it asks, `working` while it works. */
  readonly mood: MateMarkState;
  readonly corner: CrewFaceCorner | null;
  /** Its crew is at a task and it is at nothing of it: grey. */
  readonly rests: boolean;
  /** It leaves with the crew Remove crew asks about: dimmed. */
  readonly leaving: boolean;
  readonly marked: boolean;
  readonly open: boolean;
  readonly note: string | undefined;
  /** Its name, its seat and what its corner says: how it is read out. */
  readonly tip: string;
  /** What its face only hints at, on hover: why its set-up failed. */
  readonly why: string | null;
}

export interface CrewLineUpGroup {
  readonly kind: CrewMemberKind;
  /** "Leads", "Builds", "Reviews". */
  readonly caption: string;
  readonly faces: ReadonlyArray<CrewLineUpFace>;
  /** The Mate's person, in Reviews only, while nobody sits there. */
  readonly you: CrewLineUpYou | null;
  /** The ghost seat that ends the group, by its label ("Add a builder"); `null`: none. */
  readonly ghost: string | null;
}

export interface CrewLineUpModel {
  readonly size: CrewLineUpSize;
  readonly editing: boolean;
  /**
   * Leads, Builds, Reviews: always all three, in the order the work flows. One with nobody and
   * nothing in it is not drawn: a crew whose lead reviews has no Reviews.
   */
  readonly groups: readonly [CrewLineUpGroup, CrewLineUpGroup, CrewLineUpGroup];
}

const KINDS = ["lead", "writer", "reader"] as const satisfies ReadonlyArray<CrewMemberKind>;

/** A line-up of more faces than this at 44 draws them at 36. */
const ROOM_AT_44 = 6;

/**
 * Being edited, a line-up of more seats than this at 44 (its faces, the reader and its ghost
 * seats) draws them at 36: seven seats fit a card in the panel at its usual 540 at 44, eight do
 * not, so a ghost seat would stand alone on a second line; nine fit at 36.
 */
const SEATS_AT_44 = 7;

const MOOD: Record<CrewFaceState, MateMarkState> = {
  idle: "idle",
  rests: "idle",
  working: "working",
  asks: "needs",
  failed: "idle",
  leaving: "idle",
};

const CORNER: Record<CrewFaceState, CrewFaceCorner | null> = {
  idle: null,
  rests: null,
  working: "working",
  asks: "asks",
  failed: "failed",
  leaving: null,
};

/**
 * A crew's line-up. A seat with nobody in it is a ghost seat: Leads while nobody leads, Builds
 * while nobody builds, Reviews while nobody reviews at all, not the lead either. Editing,
 * Builds and Reviews always end in one, Leads still only while nobody leads (a crew has one lead).
 * At 44 it draws at 36 where its faces would not fit (`ROOM_AT_44`, `SEATS_AT_44`).
 */
export function crewLineUp(input: CrewLineUpInput): CrewLineUpModel {
  const reviewer =
    input.landing === undefined
      ? input.you
      : crewReviewer(input.you, input.seats, input.landing ?? undefined);
  const groups = KINDS.map((kind): CrewLineUpGroup => {
    const seated = input.seats.filter((seat) => seat.kind === kind);
    const person = kind === "reader" && seated.length === 0 ? reviewer : null;
    const you: CrewLineUpYou | null =
      person === null
        ? null
        : person.colleague === true
          ? { ...person, label: person.name }
          : { ...person, label: CREW_WORDS.you };
    const leadReviews = kind === "reader" && input.seats.some((seat) => seat.kind === "lead");
    const empty = seated.length === 0 && you === null && !leadReviews;
    const ghost = empty || (input.editing && kind !== "lead") ? CREW_WORDS.addSeat[kind] : null;
    return {
      kind,
      caption: CREW_WORDS.seats[kind],
      faces: seated.map((seat) => ({
        handle: seat.handle,
        name: seat.name,
        tint: seat.tint,
        shape: seat.shape,
        mood: MOOD[seat.state],
        corner: CORNER[seat.state],
        rests: seat.state === "rests",
        leaving: seat.state === "leaving",
        marked: seat.handle === input.marked,
        open: seat.handle === input.open,
        note: seat.note,
        tip: crewSeatTip(seat.name, CREW_WORDS.seats[kind], CORNER[seat.state], seat.reason),
        why: CORNER[seat.state] === "failed" ? crewSetUpFailed(seat.reason) : null,
      })),
      you,
      ghost,
    };
  });
  const faces = groups.reduce((sum, group) => sum + group.faces.length + (group.you ? 1 : 0), 0);
  const seats = groups.reduce((sum, group) => sum + (group.ghost === null ? 0 : 1), faces);
  const crowded = input.editing ? seats > SEATS_AT_44 : faces > ROOM_AT_44;
  return {
    size: input.size === 44 && crowded ? 36 : input.size,
    editing: input.editing,
    groups: [groups[0]!, groups[1]!, groups[2]!],
  };
}

/** Where a crewmate of a crew goes: its conversation in that crew, or its page. */
export type CrewSeatOpen =
  | { readonly kind: "conversation"; readonly thread: ThreadId }
  | { readonly kind: "page"; readonly handle: string; readonly crewId: string };

/**
 * Where a crewmate of a crew goes when pressed for that crew (its face in the crews' popover, the
 * Crew tab's press for what it needs): its conversation in that crew; one with no conversation
 * there yet opens its page in the Crew tab instead, so no press is dead.
 */
export function crewSeatOpens(
  crew: {
    readonly id: string;
    readonly seats: ReadonlyArray<{ readonly handle: string; readonly chat: ThreadId | null }>;
  },
  handle: string,
): CrewSeatOpen {
  const chat = crew.seats.find((seat) => seat.handle === handle)?.chat ?? null;
  return chat === null
    ? { kind: "page", handle, crewId: crew.id }
    : { kind: "conversation", thread: chat };
}

/** One of a Mate's crewmates, as its mark takes it. */
export interface CrewClusterCrewmate {
  readonly handle: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: CrewFaceState;
}

/** A crewmate's face in a small mark (`FaceCluster`, the crews' lights). */
export interface CrewClusterFace {
  readonly key: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly state: MateMarkState;
  /** The crew is at work and this face neither works nor asks: it recedes. */
  readonly quiet?: boolean | undefined;
}

/** A crew's crewmates as lights: who works now shows, and nobody ever changes place. */
export interface CrewLightsModel {
  /** In the crew's own order, whatever each is at: as many as the place has room for. */
  readonly faces: ReadonlyArray<CrewClusterFace>;
  /** How many crewmates are not drawn; 0 draws nothing. */
  readonly more: number;
  /** One of those not drawn waits on the reader. */
  readonly moreAsks: boolean;
}

/** Which of a crewmate's states its one face wears when it sits in several crews. */
const RANK: Record<CrewFaceState, number> = {
  asks: 4,
  working: 3,
  failed: 2,
  idle: 1,
  rests: 1,
  leaving: 0,
};

/**
 * A crew's crewmates as lights, the one derivation the top bar and the menu's row draw: each in its
 * own place in the given order, whatever it is at, so a glance finds the same crewmate at the same
 * spot. While the crew is at work (its run is `on`, or anyone works), who works or asks the reader
 * stands out and the rest recede (`quiet`).
 */
export function crewLights(
  crewmates: ReadonlyArray<CrewClusterCrewmate>,
  { on, room }: { readonly on: boolean; readonly room: number },
): CrewLightsModel {
  const lit = on || crewmates.some((crewmate) => crewmate.state === "working");
  const hidden = crewmates.slice(room);
  return {
    faces: crewmates.slice(0, room).map((crewmate) => ({
      key: crewmate.handle,
      tint: crewmate.tint,
      shape: crewmate.shape,
      state: MOOD[crewmate.state],
      quiet: lit && crewmate.state !== "working" && crewmate.state !== "asks",
    })),
    more: hidden.length,
    moreAsks: hidden.some((crewmate) => crewmate.state === "asks"),
  };
}

/** A crewmate in one of a Mate's crews, as the Mate's crews together take it. */
export interface MateCrewsSeat extends CrewClusterCrewmate {
  readonly name: string;
  readonly kind: CrewMemberKind;
}

/** One of a Mate's crews: whether its run is on, and its crewmates. */
export interface MateCrewsCrew {
  readonly atWork: boolean;
  readonly seats: ReadonlyArray<MateCrewsSeat>;
}

const SEAT_ORDER: Record<CrewMemberKind, number> = { lead: 0, writer: 1, reader: 2 };

/**
 * Every crewmate of a Mate's crews once, wearing its most pressing state: the crew at work first, as
 * the Mate's overview sends it (a Mate with several crews sends the crew at work, else its first),
 * then the others in the order they were made, each in seat order (lead, builders, reviewers). What
 * the top bar and the menu's row say of its crews, and whom the menu's lights are of.
 */
export function mateCrews(crews: ReadonlyArray<MateCrewsCrew>): ReadonlyArray<MateCrewsSeat> {
  const atWork = crews.findIndex((crew) => crew.atWork);
  const ordered =
    atWork <= 0 ? crews : [crews[atWork]!, ...crews.slice(0, atWork), ...crews.slice(atWork + 1)];
  const once = new Map<string, MateCrewsSeat>();
  for (const crew of ordered) {
    for (const seat of crew.seats.toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind])) {
      const before = once.get(seat.handle);
      if (before === undefined || RANK[seat.state] > RANK[before.state])
        once.set(seat.handle, before === undefined ? seat : { ...before, state: seat.state });
    }
  }
  return [...once.values()];
}
