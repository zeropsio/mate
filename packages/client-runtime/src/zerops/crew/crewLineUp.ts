/**
 * A crew's people, as every place that shows them draws them (FINAL rules 1 to 3 and 8): the
 * line-up, its crewmates as faces on one line grouped by seat (Leads, Builds, Reviews), and the
 * cluster, one compact mark standing for all of a Mate's crewmates.
 *
 * Pure: every fact arrives from the crew's seats and the reader.
 */
import type { CrewMemberKind, ThreadId } from "@t3tools/contracts";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";

import { CREW_WORDS, crewSeatTip } from "./phrases.ts";

/** What a crewmate is at, as its face says it. */
export type CrewFaceState = "idle" | "working" | "asks" | "failed" | "leaving";

/**
 * A face's corner, state only: the spinner while it works, the needs-you dot while something of
 * it waits on the reader, the failed mark where its set-up failed. Never what it runs on.
 */
export type CrewFaceCorner = "working" | "asks" | "failed";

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
  readonly tip: string;
}

export interface CrewLineUpInput {
  /** Who sits, each in its seat; within a seat, in the crew's order. */
  readonly seats: ReadonlyArray<CrewLineUpSeat>;
  /** Who reviews while no crewmate does; `null` where they are not drawn. */
  readonly you: CrewLineUpReader | null;
  /** The crew is being edited: every seat group ends in a ghost seat, every face can be removed. */
  readonly editing: boolean;
  /** 44 where the line-up is the card's body, 32 in a popover. */
  readonly size: 44 | 32;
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
  /** It leaves with the crew Remove crew asks about: dimmed. */
  readonly leaving: boolean;
  readonly marked: boolean;
  readonly open: boolean;
  readonly note: string | undefined;
  /** Its name, its seat and what its corner says. */
  readonly tip: string;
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
  /** Leads, Builds, Reviews: always all three, in the order the work flows. */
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
  working: "working",
  asks: "needs",
  failed: "idle",
  leaving: "idle",
};

const CORNER: Record<CrewFaceState, CrewFaceCorner | null> = {
  idle: null,
  working: "working",
  asks: "asks",
  failed: "failed",
  leaving: null,
};

/**
 * A crew's line-up. A seat with nobody in it is a ghost seat: Leads while nobody leads, Builds
 * while nobody builds, Reviews while nobody reviews and the reader is not drawn there. Editing,
 * Builds and Reviews always end in one, Leads still only while nobody leads (a crew has one lead).
 * At 44 it draws at 36 where its faces would not fit (`ROOM_AT_44`, `SEATS_AT_44`).
 */
export function crewLineUp(input: CrewLineUpInput): CrewLineUpModel {
  const groups = KINDS.map((kind): CrewLineUpGroup => {
    const seated = input.seats.filter((seat) => seat.kind === kind);
    const person = kind === "reader" && seated.length === 0 ? input.you : null;
    const you: CrewLineUpYou | null =
      person === null
        ? null
        : person.colleague === true
          ? {
              ...person,
              label: person.name,
              tip: crewSeatTip(person.name, CREW_WORDS.seats.reader, null),
            }
          : { ...person, label: CREW_WORDS.you, tip: CREW_WORDS.youTip };
    const empty = seated.length === 0 && you === null;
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
        leaving: seat.state === "leaving",
        marked: seat.handle === input.marked,
        open: seat.handle === input.open,
        note: seat.note,
        tip: crewSeatTip(seat.name, CREW_WORDS.seats[kind], CORNER[seat.state], seat.reason),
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

/** One of a Mate's crewmates, as its cluster takes it. */
export interface CrewClusterCrewmate {
  readonly handle: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: CrewFaceState;
}

/** A face in the cluster, as `FaceCluster` draws it. */
export interface CrewClusterFace {
  readonly key: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly state: MateMarkState;
  /** Someone else of the Mate's crews works and this face neither works nor asks: it recedes. */
  readonly quiet?: boolean | undefined;
}

/** The cluster's one corner, outside its faces. */
export type CrewClusterCorner = "working" | "asks";

export interface CrewCluster {
  /** At most three, the first on top (`crewCluster`'s order). */
  readonly faces: ReadonlyArray<CrewClusterFace>;
  /** How many more crewmates it stands for, drawn beside it as "+N"; 0 draws nothing. */
  readonly more: number;
  readonly corner: CrewClusterCorner | null;
}

/** How many faces a cluster holds whole. */
const CLUSTER_ROOM = 3;

/** Which of a crewmate's states its one face wears when it sits in several crews. */
const RANK: Record<CrewFaceState, number> = { asks: 4, working: 3, failed: 2, idle: 1, leaving: 0 };

/** While anyone works, where a face stands: who asks the reader, then who works, then the rest. */
const WHILE_WORKING: Record<CrewFaceState, number> = {
  asks: 0,
  working: 1,
  failed: 2,
  idle: 2,
  leaving: 2,
};

/**
 * A Mate's crewmates as one cluster: each once however many crews it sits in; three faces at most
 * and the count of the rest. While nobody works, in the given order (the first crew's lead first),
 * whatever anyone asks; while anyone works, who asks the reader first, then who works, then the
 * rest in the given order, so the faces drawn are the ones that matter, and the rest recede
 * (`quiet`). Its corner: the needs-you dot while anything waits on the reader, which wins over the
 * spinner while anything works; nothing otherwise. `working` and `asks` add what the crews
 * themselves are at, beyond their crewmates' faces.
 */
export function crewCluster(
  crewmates: ReadonlyArray<CrewClusterCrewmate>,
  crews: { readonly working: boolean; readonly asks: boolean } = { working: false, asks: false },
): CrewCluster {
  // One face per crewmate, where it first stands, wearing what it is at in any of its crews.
  const once = new Map<string, CrewClusterCrewmate>();
  for (const crewmate of crewmates) {
    const before = once.get(crewmate.handle);
    if (before === undefined || RANK[crewmate.state] > RANK[before.state])
      once.set(
        crewmate.handle,
        before === undefined ? crewmate : { ...before, state: crewmate.state },
      );
  }
  const any = (state: CrewFaceState) => crewmates.some((crewmate) => crewmate.state === state);
  const working = any("working");
  // A stable sort, on a copy; `toSorted` is not in Hermes.
  const ordered = working
    ? [...once.values()].sort((a, b) => WHILE_WORKING[a.state] - WHILE_WORKING[b.state])
    : [...once.values()];
  return {
    faces: ordered.slice(0, CLUSTER_ROOM).map((crewmate) => ({
      key: crewmate.handle,
      tint: crewmate.tint,
      shape: crewmate.shape,
      state: MOOD[crewmate.state],
      quiet: working && WHILE_WORKING[crewmate.state] === 2,
    })),
    more: Math.max(0, once.size - CLUSTER_ROOM),
    corner: crews.asks || any("asks") ? "asks" : crews.working || any("working") ? "working" : null,
  };
}

/** A crewmate in one of a Mate's crews, as the Mate's one cluster takes it. */
export interface MateCrewsSeat extends CrewClusterCrewmate {
  readonly name: string;
  readonly kind: CrewMemberKind;
}

/** One of a Mate's crews, as its cluster takes it: whether its run is on, and its crewmates. */
export interface MateCrewsCrew {
  readonly atWork: boolean;
  readonly seats: ReadonlyArray<MateCrewsSeat>;
}

/** A Mate's crews as one mark: the cluster, and every crewmate behind it in its order. */
export interface MateCrews {
  readonly cluster: CrewCluster;
  /** Each crewmate once, in the cluster's order, wearing its most pressing state: what it says. */
  readonly crewmates: ReadonlyArray<MateCrewsSeat>;
}

const SEAT_ORDER: Record<CrewMemberKind, number> = { lead: 0, writer: 1, reader: 2 };

/**
 * A Mate's crews as one mark, the one derivation the pill, the menu's row and the record row
 * read: the crew at work first, as the Mate's overview sends it (a Mate with several crews sends
 * the crew at work, else its first), then the others in the order they were made, each in seat
 * order (lead, builders, reviewers); every crewmate once, wearing its most pressing state.
 */
export function mateCrews(
  crews: ReadonlyArray<MateCrewsCrew>,
  state?: { readonly working: boolean; readonly asks: boolean },
): MateCrews {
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
  const crewmates = [...once.values()];
  return { cluster: crewCluster(crewmates, state), crewmates };
}
