/**
 * The test page's design room: a loop in memory that answers `DesignRoom` as HQ's structure socket
 * does for a web that reads seats (spec/live.md, "Design rooms"): what each seat says is merged
 * member by member and passed to the others at most once a tick, only when someone moved; to each
 * seat every seat but its own; leaving takes it away. A rough room (`rough`) is a bad link: each
 * word reaches each seat 0 to 80 ms late, one in twenty never, and every three seconds nothing
 * for 400 ms, then all that waited at once, in order.
 */
import type { OpStep } from "@t3tools/shared/design/ops";
import type { ToldHand } from "@t3tools/shared/design/toldHands";

import type {
  DesignRoom,
  RoomHere,
  RoomMate,
  RoomMateHands,
  RoomSeat,
} from "~/zerops/designs/designRoom";

/** As HQ merges what a person says: member by member, null taking one away. */
function mergeHere(was: RoomHere, said: RoomHere): RoomHere {
  const next: Record<string, unknown> = { ...was };
  for (const [member, value] of Object.entries(said)) {
    if (value === undefined) continue;
    if (value === null) delete next[member];
    else next[member] = value;
  }
  return next as RoomHere;
}

/** HQ passes a room's moves on at most once in this long, on its own clock's ticks. */
const TICK_MS = 50;
/** A rough room: the most a word is late, how many are lost, how often and how long it stalls. */
const ROUGH = { lateMs: 80, lost: 1 / 20, stallEveryMs: 3000, stallMs: 400 } as const;

/** A repeatable chance, so every run of the page goes the same way. */
function chances(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/** One person at one Mate: their end of the room, the same for every tab of theirs at it. */
export interface LoopSeat {
  readonly personId: string;
  readonly called: string;
  readonly picture: string | null;
  /** The Mate the person draws through, by its face; null to look without one. */
  readonly mate: (RoomMate & { readonly id: string }) | null;
}

export interface LoopRoom {
  readonly join: (seat: LoopSeat) => DesignRoom & { readonly leave: () => void };
  /** A Mate tells who of it draws here now, the whole set; none for nobody (its link ended too). */
  readonly tellHands: (mate: string, hands: ReadonlyArray<ToldHand>) => void;
}

/** A seat's ear for the others. */
interface Ear {
  readonly seat: LoopSeat;
  readonly id: string;
  readonly listener: (seats: ReadonlyArray<RoomSeat>) => void;
}

export function loopRoom(
  rough = false,
  /** It carries the seats' steps, as an HQ that offers them (`roomSteps`). */
  carriesSteps = true,
  /** The words of steps it loses, by their place in the room's order (1: the first said). */
  loses: ReadonlySet<number> = new Set(),
  /** Where a rough room's chances start: each seed plays its own bad link, the same every time. */
  seed = 11,
): LoopRoom {
  const seats = new Map<string, RoomSeat>();
  const mates = new Map<string, RoomMate>();
  const ears = new Set<Ear>();
  const drawing = new Map<string, RoomMateHands>();
  const handEars = new Set<(mates: ReadonlyArray<RoomMateHands>) => void>();
  /** Each seat's ears for the others' steps, by seat. */
  /** How many words of steps were said in the room. */
  let stepWords = 0;
  const stepEars = new Map<string, Set<(steps: ReadonlyArray<OpStep>, seat: string) => void>>();
  let queued: ReturnType<typeof setTimeout> | null = null;
  const others = (id: string) => [...seats.values()].filter((one) => one.id !== id);
  const chance = chances(seed);
  /** When each seat's ear was last told, in a rough room: a later word never overtakes it. */
  const toldAt = new Map<Ear, number>();
  const tellEar = (ear: Ear, seats: ReadonlyArray<RoomSeat>) => {
    if (!rough) {
      ear.listener(seats);
      return;
    }
    if (chance() < ROUGH.lost) return;
    const now = performance.now();
    const stalled = now % ROUGH.stallEveryMs < ROUGH.stallMs;
    const at = Math.max(
      toldAt.get(ear) ?? 0,
      stalled ? now - (now % ROUGH.stallEveryMs) + ROUGH.stallMs : now + chance() * ROUGH.lateMs,
    );
    toldAt.set(ear, at);
    setTimeout(() => {
      if (ears.has(ear)) ear.listener(seats);
    }, at - now);
  };
  const tell = () => {
    queued = null;
    for (const ear of ears) tellEar(ear, others(ear.id));
    for (const ear of handEars) ear([...drawing.values()]);
  };
  const moved = () => {
    queued ??= setTimeout(tell, TICK_MS - (performance.now() % TICK_MS));
  };
  const mateOf = (mateId: string) => mates.get(mateId) ?? null;
  return {
    tellHands: (mate, hands) => {
      if (hands.length === 0) drawing.delete(mate);
      else drawing.set(mate, { mate, hands });
      moved();
    },
    join: (seat) => {
      const id = `${seat.personId}\u0000${seat.mate?.id ?? ""}`;
      if (seat.mate) mates.set(seat.mate.id, seat.mate);
      if (!seats.has(id))
        seats.set(id, {
          id,
          personId: seat.personId,
          called: seat.called,
          picture: seat.picture,
          mateId: seat.mate?.id ?? null,
          here: {},
        });
      moved();
      let left = false;
      const mine = new Set<unknown>();
      const reader = { personId: seat.personId, mateId: seat.mate?.id ?? null };
      return {
        // Everyone the shared room has seen, by their own picture.
        pictureOf: (personId: string) =>
          [...seats.values()].find((one) => one.personId === personId)?.picture ?? null,
        // Steps pass at once, whole, to every other seat: before the next tick's moves. A rough
        // room loses one in twenty, as it loses words.
        saySteps: (steps) => {
          stepWords += 1;
          if (left || !carriesSteps || loses.has(stepWords) || (rough && chance() < ROUGH.lost))
            return;
          for (const [other, ears] of stepEars)
            if (other !== id) for (const ear of ears) setTimeout(() => ear(steps, id), 0);
        },
        hearSteps: (listener) => {
          const ears = stepEars.get(id) ?? new Set();
          stepEars.set(id, ears.add(listener));
          mine.add(listener);
          return () => {
            ears.delete(listener);
            mine.delete(listener);
          };
        },
        say: (here: RoomHere) => {
          const was = seats.get(id);
          if (left || !was) return;
          seats.set(id, { ...was, here: mergeHere(was.here, here) });
          moved();
        },
        reader: () => reader,
        mateOf,
        hear: (listener) => {
          const ear = { seat, id, listener };
          ears.add(ear);
          mine.add(ear);
          listener(others(id));
          return () => {
            ears.delete(ear);
            mine.delete(ear);
          };
        },
        hearHands: (listener) => {
          handEars.add(listener);
          mine.add(listener);
          listener([...drawing.values()]);
          return () => {
            handEars.delete(listener);
            mine.delete(listener);
          };
        },
        leave: () => {
          left = true;
          for (const ear of [...ears]) if (mine.has(ear)) ears.delete(ear);
          for (const ear of handEars) if (mine.has(ear)) handEars.delete(ear);
          for (const ear of stepEars.get(id) ?? [])
            if (mine.has(ear)) stepEars.get(id)?.delete(ear);
          seats.delete(id);
          moved();
        },
      };
    },
  };
}
